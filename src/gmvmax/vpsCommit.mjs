// VPS-COMMIT ENTRYPOINT — worker deterministik yang MENULIS PRODUKSI (kanonik).
// TERPISAH dari vpsShadow.mjs (yang shadow-only + barrier). Sengaja MENGIMPOR
// writer.mjs (tugasnya menulis) via RPC atomik gmvmax_replace_snapshot (migrasi
// 0017): DELETE+INSERT dalam 1 transaksi, idempoten (ganti snapshot tanggal sama).
//
// GUARD BERLAPIS (mustahil jalan tak sengaja):
//   - GMVMAX_RUNTIME=vps  wajib
//   - GMVMAX_COMMIT=1     wajib (tanpa ini → tolak, tak menulis)
//   - --dry-run           → hitung payload + parity, TIDAK menulis
//
// MULTI-ADVERTISER: tanpa --advertiser → loop SEMUA eligible (advertisers.mjs)
// dengan ISOLASI per-advertiser (1 gagal ≠ semua batal) + spasi antar-tenant
// (ember rate-limit tt-ads-mcp-layer dibagi → jangan tembak beruntun). Dengan
// --advertiser X → hanya X (mis. backfill manual). Token per-workspace dari
// Supabase (self-refresh). Parity vs OLD dicatat SEBELUM menimpa. Setting NON-FATAL.
//
// KETAHANAN (insiden 3 Okt 2026 — satu `fetch failed` saat refresh token = satu
// hari data hilang tanpa ada yang menambal):
//   - refresh token mengulang galat jaringan/5xx/429 (providers/supabaseTokenStore.mjs)
//   - potret keadaan-terkini (langkah 4/4b/7) HANYA untuk tanggal = kemarin WIB;
//     tanggal lampau (penambal maupun `--date` manual) menulis data performa saja
//     (currentStateCapture.mjs)
//   - di AKHIR run harian: tanggal tanpa import is_current dalam
//     GMVMAX_GAP_FILL_DAYS hari terakhir (default 7; 0 = mati) ditarik ulang
//     (gapFill.mjs). Lewati sekali jalan dengan --no-gap-fill.
import { createClient } from '@supabase/supabase-js'
import { classifyAuth, authEvent, isBlocking } from './runtime/authState.mjs'
import { resolveSnapshotDate, tzEvidence } from './runtime/jakartaDate.mjs'
import { safeLog, registerSecret } from './runtime/redact.mjs'
import { TikTokMcpProvider } from './providers/tiktokMcp.mjs'
import { loadMcpTokenFromSupabase } from './providers/supabaseTokenStore.mjs'
import { runSync } from './engine.mjs'
import { writeSnapshot, writeSnapshotVersioned } from './writer.mjs'
import { loadOldSnapshot, compareParity } from './parity.mjs'
import { acquireLock, releaseLock } from './lock.mjs'
import { makeRunId } from './reporter.mjs'
import { findDuplicateIdentities } from './identity.mjs'
import { findAdvertiser, eligibleAdvertisers, groupByWorkspace } from './advertisers.mjs'
import { advertiserTargetsForDate } from './sourceModel.mjs'
import { loadEligibleConnections } from './connections.mjs'
import { captureCurrentState, isLatestBusinessDate } from './currentStateCapture.mjs'
import { logSettingChanges } from './settingsChangeLog.mjs'
import { runGapFill, gapFillDaysFromEnv } from './gapFill.mjs'
import { openExperimentsFromApprovals, openExperimentsFromSessions, markContamination } from './experimentOpener.mjs'
import { fetchRegistryInputs, fetchAuthorizedAdvertiserIds } from './featureRegistryFetch.mjs'
import { persistRegistry, resolveWorkspaceOwner } from './featureRegistryWriter.mjs'
import { generateAndPersistDecisions } from './decisions.mjs'
import { evaluateExperiments } from './experimentEval.mjs'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const labelFor = (date) => { const [y, m, d] = date.split('-'); return `${+d} ${MONTHS[+m - 1]} ${y} (API)` }
const firstEnv = (keys) => { for (const k of keys) if (process.env[k]) return process.env[k]; return null }
function parseArgs(a) { const r = {}; for (let i = 0; i < a.length; i++) { const t = a[i]; if (t.startsWith('--')) { const k = t.slice(2), n = a[i + 1]; if (!n || n.startsWith('--')) r[k] = true; else { r[k] = n; i++ } } } return r }
const mismatch = (p) => { const c = p?.rowLevel?.counts; return c ? (c.missingInNew + c.missingInOld + c.valueDiffs + c.classificationDiffs) : 0 }
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
// Jeda antar-tenant: ember rate-limit dibagi semua workspace (terbukti per-app,
// throttle jendela-burst ~3-4 call/dtk). Beri nafas sebelum tenant berikutnya.
const INTER_ADV_DELAY_MS = 3000

// Gabung beberapa hasil runSync (>1 advertiser/workspace) → 1 snapshot. Identity
// kanonik (campaign,SPU,item) berbeda antar-advertiser (campaign_id beda) → concat
// aman. Totals dijumlahkan. Guard defensif: identity dobel = data cacat → throw.
function mergeResults(parts) {
  if (parts.length === 1) return parts[0]
  const rows = parts.flatMap(p => p.rows)
  const dups = findDuplicateIdentities(rows.filter(r => !r.isSystem))
  if (dups.length) { const e = new Error(`MERGE_DUPLICATE_IDENTITY: ${dups.length} identity dobel antar-advertiser (tak diharapkan)`); e.code = 'MERGE_DUPLICATE_IDENTITY'; throw e }
  const totals = { cost: 0, revenue: 0, orders: 0, roas: null }
  for (const p of parts) { totals.cost += p.totals.cost || 0; totals.revenue += p.totals.revenue || 0; totals.orders += p.totals.orders || 0 }
  totals.roas = totals.cost > 0 ? totals.revenue / totals.cost : null
  const completeness = rows.length > 0 ? 'COMPLETE_WITH_ROWS'
    : (parts.every(p => p.meta?.completeness === 'COMPLETE_ZERO_DATA') ? 'COMPLETE_ZERO_DATA' : 'COMPLETE_WITH_ROWS')
  const products = parts.flatMap(p => p.products || [])
  return { rows, products, totals, meta: { completeness, mergedFrom: parts.length } }
}

// Proses SATU workspace end-to-end (jalankan engine tiap advertiser-nya lalu
// GABUNG jadi 1 snapshot). TIDAK pernah throw — kembalikan {ok,...} supaya
// kegagalan satu workspace tak menjatuhkan yang lain (isolasi).
// `mode` hanya label audit/log ('commit' | 'commit-gapfill'); perilaku tulis sama.
async function processWorkspace({ sb, workspaceId, entries, date, dryRun, now, mode = 'commit' }) {
  const runId = makeRunId()
  const advIds = entries.map(e => e.advertiserId)
  // Potret keadaan-terkini hanya sah untuk kemarin WIB (lihat currentStateCapture.mjs).
  const latest = isLatestBusinessDate(date, now)

  // Token per-WORKSPACE (satu utk semua advertiser workspace ini) — self-refresh.
  let provider
  try {
    const t = await loadMcpTokenFromSupabase({ supabase: sb, workspaceId })
    registerSecret(t.accessToken)
    safeLog({ event: 'TOKEN_SOURCE', source: t.source, workspace_id: workspaceId, advertiser_ids: advIds, expiresAt: new Date(t.expiresAt).toISOString() })
    provider = new TikTokMcpProvider({ token: t.accessToken, serverUrl: t.serverUrl, expiresAt: t.expiresAt })
    const cls = classifyAuth(t.expiresAt, now, { selfRenewing: !!t.canSelfRenew }); const aev = authEvent(cls)
    safeLog({ ...aev, workspace_id: workspaceId }, aev.level === 'info' ? console.log : console.error)
    if (isBlocking(cls.state)) {
      safeLog({ event: 'ABORT_AUTH', workspace_id: workspaceId, message: 'token blocking → dilewati (workspace lain lanjut).' }, console.error)
      return { ok: false, workspaceId, advertiserId: advIds.join('+'), runId, status: 'AUTH_BLOCKING', error: 'AUTH_BLOCKING' }
    }
  } catch (e) {
    // Sampai di sini berarti jatah retry sudah habis (transient:true) ATAU server
    // menjawab definitif / galat bukan-jaringan (transient:false → tak diulang).
    // Tiap percobaan sudah punya baris TOKEN_REFRESH_ATTEMPT_FAILED sendiri.
    const transient = e.transient === true
    const attempts = e.attempts ?? null
    safeLog({ event: 'TOKEN_SOURCE_FAILED', workspace_id: workspaceId, transient, attempts, message: e.message }, console.error)
    return {
      ok: false, workspaceId, advertiserId: advIds.join('+'), runId, status: 'TOKEN_FAILED', transient,
      error: `TOKEN_SOURCE_FAILED: ${e.message}${attempts > 1 ? ` (menyerah setelah ${attempts} percobaan)` : ''}`,
    }
  }

  // Lock per-WORKSPACE (kita menulis 1 snapshot/workspace, bukan per advertiser).
  const lock = acquireLock(workspaceId, date)
  if (!lock.ok) { safeLog({ event: 'LOCKED', workspace_id: workspaceId, holder: lock.holder }, console.error); return { ok: false, workspaceId, advertiserId: advIds.join('+'), runId, status: 'LOCKED', error: 'LOCKED' } }
  try {
    // 1) Tarik tiap advertiser (spasi antar-akun) lalu GABUNG.
    const parts = []
    for (let i = 0; i < entries.length; i++) {
      if (i > 0) await sleep(INTER_ADV_DELAY_MS)
      const en = entries[i]
      const res = await runSync(provider, { advertiserId: en.advertiserId, storeId: en.storeId, date })
      safeLog({ event: 'ADVERTISER_PULLED', workspace_id: workspaceId, advertiser_id: en.advertiserId, row_count: res.rows.length, product_row_count: (res.products || []).length, totals: res.totals })
      parts.push(res)
    }
    const result = mergeResults(parts)

    // 2) Parity vs OLD SEBELUM menimpa — seberapa beda dari tulisan terakhir.
    let parity = { status: 'NO_OLD_BASELINE' }
    try {
      const old = await loadOldSnapshot(sb, workspaceId, date)
      if (old) { const cp = compareParity(old.rows, result.rows); parity = { status: cp.status, rowLevel: cp.rowLevel, old_import_id: old.import.id } }
    } catch (e) { safeLog({ event: 'PARITY_READ_FAILED', workspace_id: workspaceId, message: e.message }, console.error) }
    safeLog({ event: 'PRE_COMMIT_PARITY', workspace_id: workspaceId, status: parity.status, row_mismatch: mismatch(parity), old_import_id: parity.old_import_id ?? null })

    // 3) COMMIT atomik atau dry-run (sb:null → tak menulis).
    // CUTOVER opt-in: GMVMAX_VERSIONED_WRITER=1 → RPC versioned (no-op idempotency +
    // versioning + lineage). Default: writer lama (delete+insert) — perilaku status quo.
    const useVersioned = process.env.GMVMAX_VERSIONED_WRITER === '1'
    const w = useVersioned
      ? await writeSnapshotVersioned({ sb: dryRun ? null : sb, workspaceId, date, name: labelFor(date), result, commit: !dryRun, runId, writerKind: 'COMMIT' })
      : await writeSnapshot({ sb: dryRun ? null : sb, workspaceId, date, name: labelFor(date), result, commit: !dryRun })
    safeLog({ event: dryRun ? 'COMMIT_DRYRUN' : 'COMMIT_WRITTEN', workspace_id: workspaceId, advertiser_ids: advIds, writer: useVersioned ? 'versioned' : 'legacy', ...w, run_id: runId })

    // 4 + 4b) Potret keadaan-terkini: setelan campaign, sesi boost, otorisasi
    //     spark (NON-FATAL) — hanya saat commit DAN hanya untuk kemarin WIB.
    //     Untuk tanggal lampau fungsi ini tak memanggil TikTok & tak menulis
    //     apa pun: API-nya hanya tahu keadaan SEKARANG, menstempelnya dengan
    //     tanggal lampau memalsukan riwayat setelan.
    let stateCaptured = false
    if (!dryRun) {
      const cap = await captureCurrentState({ sb, provider, workspaceId, entries, date, now })
      stateCaptured = cap.captured === true
    }

    // 4a) Perubahan setting campaign → Log Optimasi (NON-FATAL, default ON;
    //     GMVMAX_LOG_SETTING_CHANGES=0 mematikan). Sekali per workspace SETELAH
    //     semua advertiser terpotret. Idempoten (run ulang tak menggandakan).
    //     Hanya bila potret tanggal ini BARU ditulis: tanggal lampau (penambal /
    //     `--date`) tak punya potret baru untuk di-diff.
    if (!dryRun && stateCaptured && process.env.GMVMAX_LOG_SETTING_CHANGES !== '0') {
      try {
        const lg = await logSettingChanges(sb, { workspaceId, date, now: new Date(now) })
        safeLog({ event: 'SETTING_CHANGES_LOGGED', workspace_id: workspaceId, snapshot_date: date, skipped: lg.skipped ?? null, changes: lg.changes, inserted: lg.inserted, updated: lg.updated, unchanged: lg.unchanged })
      } catch (e) { safeLog({ event: 'SETTING_CHANGES_LOG_FAILED', level: 'warn', workspace_id: workspaceId, snapshot_date: date, message: e.message }, console.error) }
    }

    // 5) Decision Intelligence (NON-FATAL, di balik flag). Generate + persist
    //    output Skills 1/2/3/4/9 utk snapshot yang BARU ditulis. Gagal generate
    //    TIDAK menjatuhkan commit (kanonik sudah aman). Default OFF sampai
    //    GMVMAX_GENERATE_DECISIONS=1 (cutover bertahap seperti versioned writer).
    if (!dryRun && w.written === true && process.env.GMVMAX_GENERATE_DECISIONS === '1') {
      try {
        const storeId = entries[0]?.storeId
        const gd = await generateAndPersistDecisions({ sb, workspaceId, storeId, date })
        safeLog({ event: 'GEN_DECISIONS_OK', workspace_id: workspaceId, snapshot_date: date, persisted: gd.persisted, validation_ok: gd.validation_ok, missing_inputs: gd.missing_inputs })
      } catch (e) {
        safeLog({ event: 'GEN_DECISIONS_FAILED', level: 'warn', workspace_id: workspaceId, snapshot_date: date, message: e.message }, console.error)
      }
    }

    // 5b) JEMBATAN 1 (NON-FATAL, ikut flag evaluasi). Buka eksperimen untuk tiap
    //     approval EXECUTED yang belum punya, lalu tandai yang jendelanya kemasukan
    //     perubahan lain. WAJIB sebelum langkah 6 supaya eksperimen yang baru dibuka
    //     langsung ikut terukur pada run yang sama. Idempoten (unique
    //     source_approval_id) → aman diulang, dan menyapu aksi lama secara surut.
    if (!dryRun && process.env.GMVMAX_EVAL_EXPERIMENTS === '1') {
      try {
        const o = await openExperimentsFromApprovals({ sb, workspaceId, storeId: entries[0]?.storeId, now })
        safeLog({ event: 'EXP_OPENED', workspace_id: workspaceId, snapshot_date: date, opened: o.opened, skipped: o.skipped ?? 0, absent: o.absent === true })
      } catch (e) { safeLog({ event: 'EXP_OPEN_FAILED', level: 'warn', workspace_id: workspaceId, snapshot_date: date, message: e.message }, console.error) }
      // JEMBATAN 2 — sesi boost yang dikerjakan di Seller Centre tak punya approval.
      // Dijalankan SETELAH potret sesi (4b) supaya boost tadi malam ikut terbaca,
      // dan SEBELUM penanda tercampur + evaluasi supaya langsung terukur hari ini.
      try {
        const os = await openExperimentsFromSessions({ sb, workspaceId, storeId: entries[0]?.storeId, now })
        safeLog({ event: 'EXP_OPENED_FROM_SESSIONS', workspace_id: workspaceId, snapshot_date: date, opened: os.opened, skipped: os.skipped ?? 0, no_subject: os.noSubject ?? 0, absent: os.absent === true })
      } catch (e) { safeLog({ event: 'EXP_OPEN_SESSIONS_FAILED', level: 'warn', workspace_id: workspaceId, snapshot_date: date, message: e.message }, console.error) }
      try {
        const m = await markContamination({ sb, workspaceId, now })
        safeLog({ event: 'EXP_CONTAMINATION_MARKED', workspace_id: workspaceId, snapshot_date: date, marked: m.marked, cleared: m.cleared ?? 0, absent: m.absent === true })
      } catch (e) { safeLog({ event: 'EXP_CONTAMINATION_FAILED', level: 'warn', workspace_id: workspaceId, snapshot_date: date, message: e.message }, console.error) }
    }

    // 6) Evaluasi eksperimen (#3b-server, NON-FATAL, flag). Hitung jendela
    //    hari ke-1–3 / ke-1–7 eksperimen dari time-series kanonik. Default OFF
    //    sampai GMVMAX_EVAL_EXPERIMENTS=1. Tak menyentuh kanonik.
    if (!dryRun && process.env.GMVMAX_EVAL_EXPERIMENTS === '1') {
      try {
        const r = await evaluateExperiments({ sb, workspaceId })
        const nFail = r.failed?.length || 0
        // Gagal sebagian/seluruhnya tidak boleh tercatat "OK" tanpa jejak sebabnya.
        if (nFail) safeLog({ event: r.updated || r.unchanged ? 'EXP_EVAL_PARTIAL' : 'EXP_EVAL_FAILED', level: 'warn', workspace_id: workspaceId, snapshot_date: date, updated: r.updated, failed: nFail, ids: r.failed.slice(0, 5).map(f => f.id), message: r.failed[0].message }, console.error)
        else safeLog({ event: 'EXP_EVAL_OK', workspace_id: workspaceId, snapshot_date: date, updated: r.updated, unchanged: r.unchanged ?? 0, failed: 0, rule_version: r.rule_version, absent: r.absent === true })
      } catch (e) {
        safeLog({ event: 'EXP_EVAL_FAILED', level: 'warn', workspace_id: workspaceId, snapshot_date: date, message: e.message }, console.error)
      }
    }

    // 7) Refresh Feature Registry (NON-FATAL, flag). Skill men-gate saran pada
    //    registry (dailyFacts feature.X.available) — tanpa refresh, gating memakai
    //    potret basi. Idempoten by-signature (persistRegistry); tenant tak eligible
    //    tetap tercatat (fetchRegistryInputs meng-gate ke record tenant saja).
    //    Default OFF sampai GMVMAX_REFRESH_REGISTRY=1 (pola flag cutover bertahap).
    //    Registry = keadaan SEKARANG juga (tak ber-tanggal, jadi tak memalsukan
    //    apa pun) — tapi untuk tanggal lampau mengulangnya per tanggal hanya
    //    membakar kuota API: penambal jalan tepat setelah run utama menyegarkannya,
    //    dan backfill `--date` manual akan disusul run harian berikutnya.
    if (!dryRun && latest && process.env.GMVMAX_REFRESH_REGISTRY === '1') {
      try {
        const authorizedAdvertiserIds = await fetchAuthorizedAdvertiserIds(provider)
        const userId = await resolveWorkspaceOwner(sb, workspaceId)
        for (const en of entries) {
          try {
            const out = await fetchRegistryInputs(provider,
              { advertiserId: en.advertiserId, storeId: en.storeId, storeAuthorizedBcId: en.storeAuthorizedBcId ?? null },
              { authorizedAdvertiserIds })
            const pr = await persistRegistry(sb, { workspaceId, userId, connectionId: en.connectionId ?? null, records: out.records })
            safeLog({ event: 'FEATURE_REGISTRY_REFRESHED', workspace_id: workspaceId, advertiser_id: en.advertiserId, eligibility: out.tenant?.status ?? null, records: out.records.length, inserted: pr.inserted, updated: pr.updated, changes: pr.changes })
          } catch (e) {
            safeLog({ event: 'FEATURE_REGISTRY_FAILED', level: 'warn', workspace_id: workspaceId, advertiser_id: en.advertiserId, message: e.message }, console.error)
          }
        }
      } catch (e) {
        safeLog({ event: 'FEATURE_REGISTRY_FAILED', level: 'warn', workspace_id: workspaceId, message: e.message }, console.error)
      }
    }

    safeLog({
      event: 'RUN_SUMMARY', run_id: runId, mode: dryRun ? 'commit-dryrun' : mode,
      workspace_id: workspaceId, advertiser_ids: advIds, snapshot_date: date,
      row_count: result.rows.length, totals: result.totals,
      pre_commit_parity: parity.status, row_mismatch: mismatch(parity),
      written: !dryRun && w.written === true, import_id: w.importId ?? null,
      current_state_captured: stateCaptured,
      status: 'SUCCESS', exit_code: 0,
    })
    return {
      ok: true, workspaceId, advertiserId: advIds.join('+'), runId, status: 'SUCCESS',
      written: !dryRun && w.written === true, importId: w.importId ?? null, parity: parity.status,
      rowCount: result.rows.length, totals: result.totals,
    }
  } catch (e) {
    safeLog({ event: 'COMMIT_FAILED', workspace_id: workspaceId, code: e.code || null, message: e.message, snapshot_date: date }, console.error)
    return { ok: false, workspaceId, advertiserId: advIds.join('+'), runId, status: 'FAILED', error: `${e.code || 'ERROR'}: ${e.message}` }
  } finally {
    releaseLock(lock.path)
  }
}

// Audit per-run per-workspace (gmvmax_sync_runs). NON-FATAL: gagal audit tak
// menggagalkan commit (mis. tabel belum ada sebelum migrasi 0021 di-apply).
async function recordSyncRun(sb, r, date, mode = 'commit') {
  try {
    const { error } = await sb.from('gmvmax_sync_runs').insert({
      workspace_id: r.workspaceId, advertiser_id: r.advertiserId, snapshot_date: date,
      run_id: r.runId ?? null, mode, status: r.status,
      row_count: r.rowCount ?? null, cost: r.totals?.cost ?? null,
      revenue: r.totals?.revenue ?? null, orders: r.totals?.orders ?? null,
      parity: r.parity ?? null, import_id: r.importId ?? null,
      error: r.error ?? null, duration_ms: r.durationMs ?? null,
    })
    if (error) throw new Error(error.message)
  } catch (e) {
    safeLog({ event: 'SYNC_RUN_AUDIT_FAILED', level: 'warn', advertiser_id: r.advertiserId, message: e.message }, console.error)
  }
}

// Muat gmvmax_tenant_advertisers (SEMUA baris — resolver perlu yang
// inactive+effective_to utk hitung jendela). Dimuat sekali per run lalu di-resolve
// per tanggal oleh advertiserTargetsForDate: HANYA advertiser aktif pada tanggal
// itu yang jadi target; 7214 pasca-migrasi jadi historical (dikeluarkan). READ-ONLY.
async function loadTenantAdvertiserRows(sb) {
  const { data, error } = await sb.from('gmvmax_tenant_advertisers')
    .select('workspace_id,store_id,advertiser_id,advertiser_role,is_active,metadata,priority')
  if (error) throw new Error(`TENANT_ADVERTISERS_LOAD_FAILED: ${error.message}`)
  return data || []
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const dryRun = args['dry-run'] === true

  // GUARD berlapis (fail-fast sebelum I/O).
  if (process.env.GMVMAX_RUNTIME !== 'vps') { safeLog({ event: 'CONTRACT_FAILED', code: 'NOT_VPS', message: 'GMVMAX_RUNTIME harus "vps".' }, console.error); process.exit(1) }
  if (!dryRun && process.env.GMVMAX_COMMIT !== '1') {
    safeLog({ event: 'COMMIT_GUARD', message: 'GMVMAX_COMMIT != "1" → MENOLAK menulis produksi. Set GMVMAX_COMMIT=1 utk commit, atau pakai --dry-run.' }, console.error)
    process.exit(1)
  }
  const sbUrl = firstEnv(['GMVMAX_SUPABASE_URL', 'SUPABASE_URL', 'VITE_SUPABASE_URL'])
  const sbKey = firstEnv(['GMVMAX_SUPABASE_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY'])
  if (!sbUrl || !sbKey) { safeLog({ event: 'CONTRACT_FAILED', code: 'MISSING_SUPABASE', message: 'URL+key Supabase wajib.' }, console.error); process.exit(1) }
  registerSecret(sbKey)

  const now = Date.now()
  const date = resolveSnapshotDate(args.date, now)

  const sb = createClient(sbUrl, sbKey, { auth: { persistSession: false } })
  const tenantSource = (process.env.GMVMAX_TENANT_SOURCE || 'registry').toLowerCase()

  // Target: --advertiser X → hanya X (backfill manual, dari registry). Else:
  //   GMVMAX_TENANT_SOURCE=connections → data-driven dari tiktok_connections (zero-touch)
  //   default 'registry' → advertisers.mjs (perilaku produksi sekarang; flip SETELAH gate).
  // Sebagai fungsi tanggal: penambal menanyakan target untuk tanggal LAMPAU, dan
  // di sumber 'membership' jawabannya bisa berbeda dari hari ini (date-effective).
  let membershipRows = null, connectionTargets = null
  const targetsFor = async (d) => {
    if (args.advertiser) return [findAdvertiser(args.advertiser)]
    if (tenantSource === 'connections') return (connectionTargets ??= await loadEligibleConnections(sb))
    if (tenantSource === 'membership') { // date-effective (7214 out pasca-migrasi)
      membershipRows ??= await loadTenantAdvertiserRows(sb)
      return advertiserTargetsForDate(membershipRows, d)
    }
    return eligibleAdvertisers()
  }
  const targets = await targetsFor(date)

  // Kelompokkan per workspace: >1 advertiser/workspace → DIJUMLAHKAN jadi 1 snapshot
  // (mis. Dasfelix migrasi akun ads, satu store). 1 workspace = 1 unit isolasi & lock.
  const workspaces = groupByWorkspace(targets)
  safeLog({ event: 'COMMIT_START', snapshot_date: date, dry_run: dryRun, commit_env: process.env.GMVMAX_COMMIT === '1', tenant_source: args.advertiser ? 'single' : tenantSource, workspace_count: workspaces.length, advertiser_ids: targets.map(a => a.advertiserId) })
  safeLog({ event: 'TZ_RESOLVED', ...tzEvidence(now, args.date || 'yesterday') })

  // Loop per-workspace + isolasi + spasi antar-workspace (ember rate-limit dibagi).
  const results = []
  for (let i = 0; i < workspaces.length; i++) {
    if (i > 0) await sleep(INTER_ADV_DELAY_MS)
    const t0 = Date.now()
    const r = await processWorkspace({ sb, workspaceId: workspaces[i].workspaceId, entries: workspaces[i].entries, date, dryRun, now })
    r.durationMs = Date.now() - t0
    if (!dryRun) await recordSyncRun(sb, r, date) // audit HANYA run produksi
    results.push(r)
  }

  const failed = results.filter(r => !r.ok)
  safeLog({
    event: 'COMMIT_BATCH_SUMMARY', snapshot_date: date, mode: dryRun ? 'commit-dryrun' : 'commit',
    total: results.length, ok: results.length - failed.length, failed: failed.length,
    failures: failed.map(f => ({ workspace_id: f.workspaceId, advertiser_id: f.advertiserId, error: f.error })),
  })

  // PENAMBAL HARI BOLONG — hanya pada run harian biasa: semua tenant, tanpa
  // --date atau `--date yesterday` (bentuk yang dipakai unit systemd). Run
  // bertarget (--advertiser) atau ber-tanggal eksplisit (--date YYYY-MM-DD)
  // adalah pekerjaan manual yang disengaja: jangan diam-diam menarik tanggal lain.
  // --dry-run: hanya memindai & melaporkan rencana, tak menarik apa pun.
  const gapDays = gapFillDaysFromEnv(process.env.GMVMAX_GAP_FILL_DAYS)
  const dailyRun = !args.advertiser && (!args.date || args.date === 'yesterday')
  let gap = null
  if (dailyRun && args['no-gap-fill'] !== true && gapDays > 0) {
    gap = await runGapFill({
      sb, workspaces, mainResults: new Map(results.map(r => [r.workspaceId, r])),
      latestDate: date, days: gapDays, dryRun, startedAt: now, pauseMs: INTER_ADV_DELAY_MS,
      entriesFor: async (workspaceId, d) =>
        groupByWorkspace(await targetsFor(d)).find(w => w.workspaceId === workspaceId)?.entries ?? null,
      processDate: async ({ workspaceId, entries, date: d }) => {
        const t0 = Date.now()
        const r = await processWorkspace({ sb, workspaceId, entries, date: d, dryRun: false, now, mode: 'commit-gapfill' })
        r.durationMs = Date.now() - t0
        await recordSyncRun(sb, r, d, 'commit-gapfill')
        return r
      },
    })
    const asLog = (list) => list.map(({ workspaceId, date: d, ...rest }) => ({ workspace_id: workspaceId, ...(d ? { snapshot_date: d } : {}), ...rest }))
    safeLog({
      event: 'GAP_FILL_SUMMARY', snapshot_date: date, days: gapDays, dry_run: dryRun, scanned: gap.scanned,
      filled: asLog(gap.filled), failed: asLog(gap.failed), deferred: asLog(gap.deferred), skipped: asLog(gap.skipped),
      scan_failed: asLog(gap.scanFailed), planned: asLog(gap.planned), recovered_workspaces: [...gap.recovered],
    }, gap.failed.length || gap.scanFailed.length ? console.error : console.log)
  } else {
    safeLog({ event: 'GAP_FILL_OFF', snapshot_date: date, reason: args.advertiser ? 'SINGLE_ADVERTISER' : !dailyRun ? 'EXPLICIT_DATE' : args['no-gap-fill'] === true ? 'FLAG' : 'DISABLED' })
  }

  // Exit 0 hanya bila SEMUA beres; partial/total gagal → 2 (systemd tandai failed → monitoring).
  // Workspace yang gagal di run utama tapi kemarinnya berhasil ditarik ulang oleh
  // penambal dianggap pulih. Tanggal lampau yang gagal ditambal / pindaian yang
  // gagal ikut membuat exit 2 — lubang yang tak tertutup harus terlihat, bukan diam.
  const unresolved = failed.filter(f => !gap?.recovered.has(f.workspaceId))
  const gapBad = gap ? gap.failed.length + gap.scanFailed.length : 0
  process.exit(unresolved.length === 0 && gapBad === 0 ? 0 : 2)
}

main().catch(e => { safeLog({ event: 'UNCAUGHT', message: e.message, code: e.code || null }, console.error); process.exit(1) })
