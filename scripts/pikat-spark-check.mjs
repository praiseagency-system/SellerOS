// Pemeriksa harian kode spark dari Pikat (server, tanpa browser).
//
// Kenapa: kode yang dikumpulkan Pikat dulu hanya diperiksa di BROWSER, satu
// kode tiap ±1,2 detik (batas laju TikTok), dan hanya selama halaman Boost
// Center terbuka. Dengan ±1.000 kode, antrean tak pernah habis (3 Des 2026: 873
// kode berstatus NEW) dan hampir tak ada yang sampai ke "Siap diajukan".
//
// Skrip ini dipanggil gmvmax-daily-sync.sh (launchd 07:30, NON-FATAL) dan bisa
// dijalankan manual. Per workspace yang tersambung ke Pikat:
//   1. tarik kode terbaru dari Pikat (pullIntoInbox, sama dengan tombol "Tarik")
//   2. periksa kode NEW ke TikTok (tt_video_info_get, READ-ONLY — tidak mengikat
//      apa pun), keputusan memakai aturan yang sama dengan browser
//      (utils/sparkPreview.js), lalu simpan hasilnya
//   3. samakan status dengan ikatan di akun ads aktif, dua arah: video yang ternyata
//      terikat → "Sudah terikat"; yang ikatannya hilang → kodenya diperiksa ulang
//   4. laporkan status ke Spark Center Pikat (reportToPikat)
// Mengikat TETAP lewat lonceng persetujuan di aplikasi — skrip ini tidak pernah
// mengikat atau membelanjakan apa pun.
//
// Galat sementara (jaringan/MCP) TIDAK dicap "kode tidak valid": kode dilewati
// dan dicoba lagi besok. Token TikTok kedaluwarsa → workspace dilewati (token
// diperbarui otomatis saat tim membuka aplikasi).
//
// Pakai:  node scripts/pikat-spark-check.mjs [--dry-run] [--max=600] [--ws=<uuid>]
// Butuh:  .env.local (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) &
//         .env.sync.local (SUPABASE_SECRET_KEY) di root repo. Tak mencetak token.
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const arg = (k) => process.argv.find(a => a === `--${k}` || a.startsWith(`--${k}=`))
const argVal = (k, d) => { const a = arg(k); return a && a.includes('=') ? a.split('=').slice(1).join('=') : d }
const DRY = !!arg('dry-run')
const MAX = Math.max(1, Number(argVal('max', process.env.PIKAT_CHECK_MAX || 600)))
const ONLY_WS = argVal('ws', null)
const GAP_MS = Number(process.env.PIKAT_CHECK_GAP_MS || 1100)   // ≤ 55 panggilan/menit
const MAX_TRANSIENT = 5                                         // galat sementara beruntun → berhenti
const emit = (o) => process.stdout.write(JSON.stringify({ ts: new Date().toISOString(), ...o }) + '\n')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

function parseEnv(file) {
  const p = join(REPO, file)
  if (!existsSync(p)) return {}
  return Object.fromEntries(readFileSync(p, 'utf8').split('\n')
    .map(l => l.trim()).filter(l => l && !l.startsWith('#') && l.includes('='))
    .map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')] }))
}
const env = { ...parseEnv('.env.local'), ...parseEnv('.env.sync.local'), ...process.env }
process.env.SUPABASE_URL ||= env.SUPABASE_URL || env.VITE_SUPABASE_URL || ''
process.env.SUPABASE_ANON_KEY ||= env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || ''
process.env.SUPABASE_SECRET_KEY ||= env.SUPABASE_SECRET_KEY || ''
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  emit({ event: 'PIKAT_CHECK', state: 'NO_ENV', message: 'SUPABASE_URL / SUPABASE_SECRET_KEY tidak ditemukan' })
  process.exit(3)
}

// Modul server yang sudah ada (dipakai endpoint Vercel) — env di atas wajib
// terpasang sebelum dipakai (mereka membaca env saat dipanggil).
const { pullIntoInbox, reportToPikat, videoTerikat } = await import('../api/_lib/pikat.js')
const { callBusinessTool, sanitizeAuthCode } = await import('../api/gmvmax/tt-video.js')
const { resolveConnectionTrusted } = await import('../api/_lib/tiktokToken.js')
const { judgePreview, perluJadiTerikat, STATUS_DISAMAKAN, SARING_BUKAN_ANTREAN, STATUS_TERIKAT, potretSegar, ikatanHilang, patchIkatanHilang } = await import('../src/utils/sparkPreview.js')
const { withRetry, isTransientNetError, isRetryableStatus } = await import('../src/utils/netRetry.js')
const logRetry = (what) => (e, attempt, delay) => emit({ event: 'PIKAT_CHECK', state: 'RETRY', what, attempt, delay_ms: delay, error: String(e?.cause?.code || e?.message || e).slice(0, 120) })

// Galat jaringan sesaat / 429/502–504 diulang (job jalan tak lama setelah
// laptop bangun). Semua panggilan idempoten (GET, atau PATCH ke nilai tetap).
async function service(path, init = {}) {
  return withRetry(async () => {
    const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: process.env.SUPABASE_SECRET_KEY, Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`,
        Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers || {}),
      },
      signal: AbortSignal.timeout(30000),
    })
    const t = await r.text()
    if (!r.ok) throw Object.assign(new Error(`PostgREST ${r.status}: ${t.slice(0, 160)}`), { retryable: isRetryableStatus(r.status) })
    return t.trim() ? JSON.parse(t) : null
  }, { onRetry: logRetry('supabase') })
}

// Pikat tak terjangkau / waktu habis (9 Des 2026, Asterixsty) = sesaat → ulang.
// Token Pikat ditolak / balasan salah = bukan sesaat → langsung dilaporkan.
const pullRetryable = (e) => e?.error === 'pikat_unreachable' || isTransientNetError(e)
const q = encodeURIComponent

async function barisBerstatus(ws, statuses, select) {
  const rows = []
  for (let from = 0; from < 20000; from += 1000) {
    const part = await service(`pikat_spark_inbox?workspace_id=eq.${q(ws)}&status=in.(${statuses.join(',')})&select=${select}&order=id.asc&offset=${from}&limit=1000`)
    rows.push(...(part || []))
    if (!part || part.length < 1000) break
  }
  return rows
}

// Baris yang sudah diperiksa tapi videonya kini terikat di AKUN ADS AKTIF → ALREADY.
// DRY: hanya dihitung. Mengembalikan jumlah baris yang (akan) dipindah.
async function samakanTerikat(ws, bound) {
  const rows = await barisBerstatus(ws, STATUS_DISAMAKAN, 'id,video_id,status,approval_id')
  const ids = perluJadiTerikat(rows, bound).map(r => r.id)
  if (DRY) return ids.length
  let n = 0
  for (let i = 0; i < ids.length; i += 100) {
    const jadi = await service(`pikat_spark_inbox?workspace_id=eq.${q(ws)}&id=in.(${ids.slice(i, i + 100).join(',')})&status=in.(${STATUS_DISAMAKAN.join(',')})&or=(${SARING_BUKAN_ANTREAN})&select=id`, {
      method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ status: 'ALREADY', updated_at: new Date().toISOString() }),
    })
    n += (jadi || []).length
  }
  return n
}

async function newRows(ws) {
  const out = []
  for (let from = 0; from < 10000; from += 1000) {
    const rows = await service(`pikat_spark_inbox?workspace_id=eq.${q(ws)}&status=eq.NEW&select=id,video_id,spark_code,status&order=recorded_at.desc.nullslast&offset=${from}&limit=1000`)
    out.push(...(rows || []))
    if (!rows || rows.length < 1000) break
  }
  return out
}

async function checkWorkspace(ws) {
  const base = { event: 'PIKAT_CHECK', ws: ws.slice(0, 8) }
  if (!DRY) {
    try { const r = await withRetry(() => pullIntoInbox(ws), { tries: 3, isRetryable: pullRetryable, onRetry: logRetry('pikat_pull') }); emit({ ...base, step: 'pull', ...r }) } catch (e) { emit({ ...base, step: 'pull', error: String(e?.message || e).slice(0, 160) }) }
  }
  let conn = null, expired = false
  try { conn = await resolveConnectionTrusted(ws) } catch (e) {
    if (e.error === 'reconnect_required') expired = true
    else if (e.error !== 'not_connected') throw e
  }
  const rows = await newRows(ws)
  if (expired) { emit({ ...base, state: 'SKIP_TOKEN_EXPIRED', pending: rows.length }); return }
  if (!conn?.access_token || !conn?.advertiser_id) { emit({ ...base, state: 'SKIP_NO_TIKTOK', pending: rows.length }); return }
  const { bound, capturedAt } = await videoTerikat(ws)
  // Gagal menyamakan tak menghentikan pemeriksaan kode baru; dicoba lagi besok.
  try { emit({ ...base, step: 'samakan_terikat', dry: DRY, terikat: bound.size, dipindah: await samakanTerikat(ws, bound) }) } catch (e) { emit({ ...base, step: 'samakan_terikat', error: String(e?.message || e).slice(0, 160) }) }
  // Tertulis terikat tapi ikatannya hilang → antre diperiksa ulang, setelah kode baru.
  let hilang = []
  if (potretSegar(capturedAt)) {
    try { hilang = ikatanHilang(await barisBerstatus(ws, STATUS_TERIKAT, 'id,video_id,spark_code,status,preview'), bound) } catch (e) { emit({ ...base, step: 'ikatan_hilang', error: String(e?.message || e).slice(0, 160) }) }
  }
  emit({ ...base, step: 'ikatan_hilang', dry: DRY, potret_segar: potretSegar(capturedAt), periksa_ulang: hilang.length })
  const antre = [...rows, ...hilang].slice(0, MAX)
  if (DRY) { emit({ ...base, state: 'DRY_RUN', pending: rows.length, would_check: antre.length }); return }

  const tally = { READY: 0, MISMATCH: 0, INVALID: 0, ALREADY: 0, skipped: 0 }
  const ulang = { diubah: 0, dibiarkan: 0 }
  let transient = 0, calls = 0, stop = null
  for (const row of antre) {
    let info = null, err = null
    if (!bound.has(String(row.video_id))) {
      if (calls++) await sleep(GAP_MS)
      const r = await callBusinessTool(conn.access_token, 'tt_video_info_get', { advertiser_id: String(conn.advertiser_id), auth_code: sanitizeAuthCode(row.spark_code) })
      if (r.error === 'auth') { stop = 'TOKEN_REJECTED'; break }
      if (r.error && r.error !== 'tiktok_error') {          // jaringan / MCP: coba lagi besok
        tally.skipped++
        if (++transient >= MAX_TRANSIENT) { stop = 'TOO_MANY_TRANSIENT'; break }
        continue
      }
      transient = 0
      if (r.error) err = r.error_description || 'kode ditolak TikTok'
      else info = r.data
    }
    const verdict = judgePreview(row, info, err, bound)
    if (STATUS_TERIKAT.includes(row.status)) {
      const patch = patchIkatanHilang(row, verdict)
      // status=eq.<asal>: baris yang berubah di antaranya (mis. baru diikat) tak tertimpa.
      const jadi = patch && await service(`pikat_spark_inbox?id=eq.${q(row.id)}&workspace_id=eq.${q(ws)}&status=eq.${row.status}&select=id`, {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }),
      })
      ulang[jadi?.length ? 'diubah' : 'dibiarkan']++
      continue
    }
    await service(`pikat_spark_inbox?id=eq.${q(row.id)}&workspace_id=eq.${q(ws)}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ ...verdict, updated_at: new Date().toISOString() }),
    })
    tally[verdict.status] = (tally[verdict.status] || 0) + 1
  }
  try { await reportToPikat(ws) } catch (e) { emit({ ...base, step: 'report', error: String(e?.message || e).slice(0, 160) }) }
  emit({ ...base, state: stop || 'DONE', pending_before: rows.length, checked: Object.values(tally).reduce((a, b) => a + b, 0) - tally.skipped, calls, ...tally, periksa_ulang: ulang })
}

const links = await service(`pikat_links?select=workspace_id${ONLY_WS ? `&workspace_id=eq.${q(ONLY_WS)}` : ''}`)
emit({ event: 'PIKAT_CHECK', state: 'START', workspaces: (links || []).length, max: MAX, dry: DRY })
let failed = 0
for (const l of links || []) {
  try { await checkWorkspace(l.workspace_id) } catch (e) { failed++; emit({ event: 'PIKAT_CHECK', ws: String(l.workspace_id).slice(0, 8), state: 'ERROR', error: String(e?.message || e).slice(0, 200) }) }
}
emit({ event: 'PIKAT_CHECK', state: 'END', failed })
process.exit(failed ? 1 : 0)
