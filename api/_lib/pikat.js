// Sambungan Pikat → SellerOS (28 Sep 2026): kode spark yang dikumpulkan Pikat
// dari kreator masuk ke kotak "Kode dari Pikat" di halaman Boost.
//
// Pola izin sama dengan api/_lib/team.js & tiktokToken.js, dan urutannya sama
// pentingnya: PERAN pemanggil diperiksa dulu dengan JWT-nya sendiri (RLS yang
// memutuskan), baru service_role dipakai. Token Pikat (`psl_…`) tak pernah
// terbaca browser — kolomnya tidak di-grant (migrasi 0064).
//
//   connect / disconnect  → owner saja (sama seperti koneksi TikTok)
//   pull                  → owner & editor (viewer hanya membaca kotaknya)
import { selectAsUser } from './guard.js'
import { service, TeamError } from './team.js'
import { kodeKedaluwarsa } from '../../src/utils/sparkPreview.js'

export const PIKAT_ERR = TeamError
const isUuid = (v) => /^[0-9a-f-]{36}$/i.test(v || '')

// Base URL Pikat. Bisa ditimpa env tanpa mengubah kode (staging / domain baru).
export const pikatBaseUrl = () =>
  String(process.env.PIKAT_API_URL || 'https://app.praiseagency.id').trim().replace(/\/+$/, '')

// 90 hari / 1000 kode = batas atas feed Pikat. Izin spark berlaku 30/60/365 hari,
// jadi kode video yang lebih tua dari sebulan masih sering bisa dipakai.
export const TARIK_HARI = 90
export const TARIK_BATAS = 1000

// Sampai 28 Sep 2026 kode ber-'+' dikirim sebagai '%2B' dan selalu ditolak TikTok
// ("Post code is incorrect") — lihat sanitizeAuthCode. Vonis INVALID sebelum
// perbaikan itu dikembalikan ke NEW supaya diperiksa ulang; setelahnya tidak.
export const PLUS_FIX_AT = '2026-09-28T13:00:00Z'
// Filter PostgREST: vonis INVALID yang sebenarnya galat token akses/refresh.
// (`*` = wildcard ilike PostgREST; tak perlu di-escape di query.)
export const TOKEN_ERROR_FILTER = 'ilike.*token*expired*'

export async function roleOf(userJwt, userId, workspaceId) {
  if (!isUuid(workspaceId)) throw new TeamError(400, 'invalid_request', 'workspace_id bukan UUID.')
  let rows
  try {
    rows = await selectAsUser(
      userJwt,
      `workspace_members?workspace_id=eq.${encodeURIComponent(workspaceId)}` +
      `&user_id=eq.${encodeURIComponent(userId)}&select=role&limit=1`
    )
  } catch (e) {
    throw new TeamError(502, 'membership_lookup_failed', String(e?.message || e))
  }
  return Array.isArray(rows) && rows[0] ? rows[0].role : null
}

export async function assertRole(userJwt, userId, workspaceId, allowed) {
  const role = await roleOf(userJwt, userId, workspaceId)
  // "Bukan anggota" dan "peran kurang" sengaja berjawaban sama.
  if (!allowed.includes(role)) {
    throw new TeamError(403, 'forbidden_workspace', `Butuh peran ${allowed.join('/')} di workspace ini.`)
  }
  return role
}

// Panggil feed Pikat. Galat dari Pikat diteruskan dengan pesan yang bisa
// ditindaklanjuti (token dicabut ≠ Pikat sedang mati).
export async function fetchPikatCodes(token, { days = TARIK_HARI, limit = TARIK_BATAS } = {}, fetchImpl = fetch) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 15_000)
  let r
  try {
    r = await fetchImpl(`${pikatBaseUrl()}/api/v1/selleros/spark-codes?days=${days}&limit=${limit}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: ctl.signal,
    })
  } catch (e) {
    throw new TeamError(502, 'pikat_unreachable', `Pikat tak terjangkau: ${e?.name === 'AbortError' ? 'waktu habis' : String(e?.message || e)}`)
  } finally {
    clearTimeout(timer)
  }
  const text = await r.text()
  let j
  try { j = text.trim() ? JSON.parse(text) : null } catch { j = null }
  if (r.status === 401) {
    throw new TeamError(401, 'pikat_token_rejected', 'Token Pikat ditolak (dicabut atau salah tempel). Buat token baru di Pikat → License Key → Sambungan SellerOS.')
  }
  if (!r.ok || !j || !Array.isArray(j.items)) {
    throw new TeamError(502, 'pikat_error', j?.error || `Pikat membalas ${r.status}.`)
  }
  return j
}

// Rencana tulis kotak masuk. Dipisah murni supaya bisa diuji tanpa database.
//   baru/berubah → baris penuh, status kembali NEW (kreator mengirim kode baru —
//                  keputusan lama atas kode lama tak berlaku lagi)
//   sama         → hanya metadata (views, label) yang disegarkan; status &
//                  keputusan tim Ads tak disentuh
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))

export function planInbox(workspaceId, items, existing, nowIso) {
  const lama = new Map(existing.map(e => [String(e.video_id), e]))
  const full = []
  const meta = []
  let baru = 0, berubah = 0
  for (const it of items) {
    const videoId = String(it.videoId || '')
    const code = String(it.sparkCode || '').trim()
    if (!/^\d{8,25}$/.test(videoId) || !code) continue
    const m = {
      workspace_id: workspaceId,
      video_id: videoId,
      tiktok_username: it.tiktokUsername || null,
      source: it.source || null,
      label: it.label || null,
      views: num(it.views),
      likes: num(it.likes),
      comments: num(it.comments),
      shares: num(it.shares),
      gmv_organic: num(it.gmvOrganik),
      uploaded_at: it.uploadedAt || null,
      recorded_at: it.recordedAt || null,
      updated_at: nowIso,
    }
    const e = lama.get(videoId)
    if (!e || e.spark_code !== code) {
      if (e) berubah++; else baru++
      full.push({
        ...m, spark_code: code, status: 'NEW', preview: null,
        approval_id: null, decided_by: null, decided_at: null,
      })
    } else {
      // spark_code WAJIB ikut walau tak berubah: upsert = INSERT … ON CONFLICT, dan
      // Postgres memeriksa NOT NULL pada baris calon SEBELUM konflik — tanpa kolom
      // ini seluruh kiriman ditolak dan tarikan berhenti di tengah (terjadi 28 Sep:
      // metrik tak pernah terisi, panen & laporan status tak pernah jalan).
      // status sengaja TIDAK ikut, jadi keputusan tim Ads tak tersentuh.
      meta.push({ ...m, spark_code: code })
    }
  }
  return { full, meta, baru, berubah }
}

// Kolom metrik 0065 — bila migrasinya belum dijalankan, tulis tanpa kolom ini.
export const METRIC_COLS = ['likes', 'comments', 'shares', 'gmv_organic']

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n))

const strip = (rows) => rows.map(r => Object.fromEntries(Object.entries(r).filter(([k]) => !METRIC_COLS.includes(k))))
export const isMissingColumn = (e) => /PGRST204|Could not find the '(likes|comments|shares|gmv_organic)' column/i.test(String(e?.description || e?.message || ''))

async function upsert(rows) {
  if (!rows.length) return
  const send = (body) => service('pikat_spark_inbox?on_conflict=workspace_id,video_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(body),
  })
  try { await send(rows) } catch (e) {
    if (!isMissingColumn(e)) throw e
    await send(strip(rows))
  }
}

// Tulis kode dari feed Pikat ke kotak masuk (baru/berubah → NEW; sama → metadata).
export async function mergeIntoInbox(workspaceId, items, nowIso) {
  const ids = [...new Set(items.map(it => String(it.videoId || '')).filter(v => /^\d{8,25}$/.test(v)))]
  // Paralel: 1000 kode = 10 potongan; berurutan memakan sebagian besar batas waktu fungsi.
  const existing = (await Promise.all(chunk(ids, 100).map(part => service(
    `pikat_spark_inbox?workspace_id=eq.${encodeURIComponent(workspaceId)}` +
    `&video_id=in.(${part.join(',')})&select=video_id,spark_code,status`
  )))).flatMap(rows => (Array.isArray(rows) ? rows : []))
  const plan = planInbox(workspaceId, items, existing, nowIso)
  await Promise.all([...chunk(plan.full, 200), ...chunk(plan.meta, 200)].map(upsert))
  return plan
}

export async function readLinkToken(workspaceId) {
  const rows = await service(
    `pikat_links?workspace_id=eq.${encodeURIComponent(workspaceId)}&select=token&limit=1`
  )
  return Array.isArray(rows) && rows[0] ? rows[0].token : null
}

export async function pullIntoInbox(workspaceId, fetchImpl = fetch) {
  const token = await readLinkToken(workspaceId)
  if (!token) throw new TeamError(404, 'not_connected', 'Pikat belum tersambung untuk workspace ini (Pengaturan → Integrasi).')

  const nowIso = new Date().toISOString()
  let feed
  try {
    feed = await fetchPikatCodes(token, {}, fetchImpl)
  } catch (e) {
    // Catat galatnya supaya kartu sambungan bisa menjelaskan kenapa kotak kosong.
    await service(`pikat_links?workspace_id=eq.${encodeURIComponent(workspaceId)}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ last_error: String(e?.description || e?.message || e).slice(0, 300), updated_at: nowIso }),
    }).catch(() => {})
    throw e
  }

  // '+' di query PostgREST wajib %2B — tanpa itu terbaca spasi.
  await service(
    `pikat_spark_inbox?workspace_id=eq.${encodeURIComponent(workspaceId)}&status=eq.INVALID` +
    `&spark_code=like.*%2B*&updated_at=lt.${PLUS_FIX_AT}`,
    { method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'NEW', preview: null, updated_at: nowIso }) }
  )

  // Kode yang dicap INVALID karena TOKEN TikTok ditolak ("refresh token
  // expired"), bukan karena kodenya salah → kembalikan NEW supaya diperiksa
  // ulang. Sejak callBusinessTool memetakan galat token ke 'auth', vonis seperti
  // ini tak tercipta lagi; langkah ini menyembuhkan sisa lama (946 kode
  // Asterixsty, 2 Des 2026) dan aman diulang tiap tarikan.
  await service(
    `pikat_spark_inbox?workspace_id=eq.${encodeURIComponent(workspaceId)}&status=eq.INVALID` +
    `&preview->>error=${TOKEN_ERROR_FILTER}`,
    { method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'NEW', preview: null, updated_at: nowIso }) }
  )

  const plan = await mergeIntoInbox(workspaceId, feed.items, nowIso)

  await service(`pikat_links?workspace_id=eq.${encodeURIComponent(workspaceId)}`, {
    method: 'PATCH', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      last_pulled_at: nowIso, last_error: null, updated_at: nowIso,
      pikat_workspace_id: feed.workspace?.id ?? null,
      pikat_workspace_name: feed.workspace?.name ?? null,
    }),
  })
  // Status ikut dikirim tiap tarikan (menangkap ikatan & kedaluwarsa dari potret
  // harian). Gagal lapor tak menggagalkan tarikan.
  let dilaporkan
  try { dilaporkan = (await reportToPikat(workspaceId, fetchImpl)).reported } catch { dilaporkan = null }
  // F3/F4 (panen & permintaan) sengaja TIDAK di sini: browser memanggil action
  // 'harvest' terpisah sesudah tarikan, supaya satu fungsi tak melewati batas waktu.
  return { ditarik: feed.items.length, baru: plan.baru, berubah: plan.berubah, dilaporkan, pikat: feed.workspace || null }
}

// ── Potret otorisasi spark AKUN AKTIF ───────────────────────────────────────
// Akun aktif = advertiser di Pengaturan → Integrasi (tiktok_connections), akun
// yang sama tempat kode dari Pikat diikat (src/data/gmvmaxSpark.js).
//
// Kenapa disaring per akun (18 Des 2026): AsterixSty pindah akun ads awal Des.
// Potret "terbaru se-workspace" sempat berisi otorisasi akun LAMA (82 video), dan
// status itu terkirim ke Pikat sebagai "Terikat" padahal di akun baru baru 4.
// Workspace tanpa advertiser terpilih memakai potret terbaru se-workspace (lama).
export async function activeSparkAuth(workspaceId, select = 'item_id,auth_code,ad_auth_status,auth_end_time') {
  const ws = encodeURIComponent(workspaceId)
  const conn = await service(`tiktok_connections?workspace_id=eq.${ws}&select=advertiser_id&limit=1`)
  const adv = conn?.[0]?.advertiser_id ? String(conn[0].advertiser_id) : null
  const byAdv = adv ? `&advertiser_id=eq.${encodeURIComponent(adv)}` : ''
  // created_at baris potret = kapan potret diambil (worker pagi). Ikatan yang
  // dieksekusi SESUDAH jam ini belum tercermin di potret.
  const last = await service(
    `gmvmax_spark_auth?workspace_id=eq.${ws}${byAdv}&select=snapshot_date,created_at&order=snapshot_date.desc,created_at.desc&limit=1`
  )
  const snapshotDate = last?.[0]?.snapshot_date || null
  const capturedAt = last?.[0]?.created_at || null
  if (!snapshotDate) return { advertiserId: adv, snapshotDate: null, capturedAt: null, rows: [] }
  const rows = await service(
    `gmvmax_spark_auth?workspace_id=eq.${ws}${byAdv}&snapshot_date=eq.${snapshotDate}&select=${select}&limit=5000`
  ) || []
  return { advertiserId: adv, snapshotDate, capturedAt, rows }
}

// ── Status balik ke Pikat ────────────────────────────────────────────────────
// Vonis kotak masuk + potret otorisasi spark akun aktif → status yang dipahami Pikat.
// Dihitung dari database (bukan kiriman browser) supaya tak bisa dipalsukan.
//
// Siapa yang benar soal "terikat":
//   - potret akun aktif ada → potret itu yang menentukan. Vonis BOUND/ALREADY di
//     kotak hanya dipercaya bila LEBIH BARU dari potret (diikat setelah potret
//     diambil); vonis lama bisa milik akun ads sebelumnya.
//   - belum ada potret → vonis kotak dipercaya (perilaku lama).
//   - ikat/lepas yang DIEKSEKUSI SellerOS sesudah potret diambil (`ikatan`,
//     dari gmvmax_approvals) menang atas potret: termasuk ikatan manual
//     ("Tambah kode") yang tak lewat kotak Pikat (18 Des 2026: 3 video diikat
//     sore hari tak muncul sebagai Terikat sampai potret besok pagi).
const tglWibIso = (iso) => {
  const t = Date.parse(String(iso || ''))
  return Number.isFinite(t) ? new Date(t + 7 * 3600000).toISOString().slice(0, 10) : null
}

export function statusForPikat(row, auth, nowMs = Date.now(), { snapshotDate = null, capturedAt = null, ikatan = null } = {}) {
  const base = { videoId: String(row.video_id), sparkCode: row.spark_code }
  if (ikatan === 'UNBIND') return { ...base, status: 'PENDING' }
  if (ikatan === 'BIND') {
    // Kode baru → izin baru; tanggal habis dari potret lama tak berlaku lagi.
    return { ...base, status: 'BOUND', authEndTime: null }
  }
  const vonisTerikat = row.status === 'BOUND' || row.status === 'ALREADY'
  const lebihBaru = () => {
    const t = Date.parse(String(row.decided_at || ''))
    const c = Date.parse(String(capturedAt || ''))
    if (Number.isFinite(t) && Number.isFinite(c)) return t > c
    return (tglWibIso(row.decided_at) || '') >= String(snapshotDate)
  }
  const vonisBaru = !snapshotDate || (row.status === 'BOUND' && lebihBaru())
  const bound = auth?.ad_auth_status === 'AUTHORIZED' || (vonisTerikat && vonisBaru)
  if (auth?.ad_auth_status === 'EXPIRED') return { ...base, status: 'EXPIRED', authEndTime: auth.auth_end_time || null }
  if (bound) {
    const end = auth?.auth_end_time || null
    const lewat = end && Date.parse(String(end).replace(' ', 'T')) <= nowMs
    return { ...base, status: lewat ? 'EXPIRED' : 'BOUND', authEndTime: end }
  }
  // Ditolak/gagal karena izinnya sudah habis → Kedaluwarsa di Pikat, bukan "tidak valid"
  // (kreator tak ditagih ulang kode yang sebenarnya sah).
  if (kodeKedaluwarsa(row, nowMs)) {
    return { ...base, status: 'EXPIRED', authEndTime: row.preview?.auth_end_time || null, detail: row.preview?.error || '' }
  }
  switch (row.status) {
    case 'INVALID': return { ...base, status: 'INVALID', detail: row.preview?.error || '' }
    case 'MISMATCH': return { ...base, status: 'MISMATCH', detail: row.preview?.item_id ? `kode untuk video ${row.preview.item_id}` : '' }
    case 'FAILED': return { ...base, status: 'FAILED', detail: row.preview?.error || '' }
    case 'DISMISSED': return { ...base, status: 'DISMISSED' }
    default: return { ...base, status: 'PENDING' }
  }
}

// Ikat/lepas yang dieksekusi SellerOS sesudah `sinceIso` → video → 'BIND'|'UNBIND'
// (yang terakhir menang). Semua jalur ikat (kotak Pikat via 🔔, "Tambah kode",
// Spark Binding) mencatat approval SPARK_BIND/SPARK_UNBIND berstatus EXECUTED.
export function petaIkatan(approvals) {
  const out = new Map()
  const urut = [...(approvals || [])].sort((a, b) => String(a.executed_at).localeCompare(String(b.executed_at)))
  for (const a of urut) {
    const v = a?.target?.video_id || a?.execution_result?.read_back?.item_id
    if (!v || !/^\d{8,25}$/.test(String(v))) continue
    if (a.action_type === 'SPARK_BIND') out.set(String(v), 'BIND')
    else if (a.action_type === 'SPARK_UNBIND') out.set(String(v), 'UNBIND')
  }
  return out
}

async function ikatanSejak(workspaceId, sinceIso) {
  const rows = await service(
    `gmvmax_approvals?workspace_id=eq.${encodeURIComponent(workspaceId)}` +
    '&action_type=in.(SPARK_BIND,SPARK_UNBIND)&status=eq.EXECUTED' +
    `&executed_at=gt.${encodeURIComponent(sinceIso)}` +
    '&select=action_type,target,execution_result,executed_at&order=executed_at.asc&limit=1000'
  ) || []
  return petaIkatan(rows)
}

// Batas Pikat per kiriman (MAKS_LAPORAN di Pikat) dan batas baca kotak masuk.
export const LAPOR_PER_KIRIM = 1000
const BACA_PER_HALAMAN = 1000            // = max-rows PostgREST Supabase
const BACA_MAKS = 20000

async function allInboxRows(workspaceId) {
  const out = []
  for (let from = 0; from < BACA_MAKS; from += BACA_PER_HALAMAN) {
    const rows = await service(
      `pikat_spark_inbox?workspace_id=eq.${encodeURIComponent(workspaceId)}` +
      `&select=video_id,spark_code,status,preview,decided_at&order=video_id.asc&offset=${from}&limit=${BACA_PER_HALAMAN}`
    ) || []
    out.push(...rows)
    if (rows.length < BACA_PER_HALAMAN) return { rows: out, complete: true }
  }
  return { rows: out, complete: false }
}

// Laporan LENGKAP: semua kode di kotak, dikirim per 1000. Dulu hanya 1000 baris
// terbaru yang terkirim, sehingga status video di luar jendela itu (mis. "Terikat"
// dari akun ads lama) tertinggal selamanya di Pikat.
//
// Urutan:
//   1. semua status kotak, per 1000 → Pikat membalas `reportedAt` (jam Pikat)
//   2. panen ulang otorisasi akun aktif (spark-harvest) — status hasil panen
//      ikut tertulis ulang SETELAH (1), jadi tak ikut terhapus di langkah 3
//   3. `fullSync.since` = reportedAt potongan pertama → Pikat menghapus status
//      yang tak ditulis ulang kali ini (sisa akun lama / kode yang sudah hilang
//      dari kotak). Status "Diminta tim Ads" (REQUESTED) tak disentuh Pikat.
// Jam Pikat sendiri yang dipakai — tak bergantung jam laptop/Vercel. Pikat versi
// lama tak membalas `reportedAt` → pembersihan dilewati, aman.
export async function reportToPikat(workspaceId, fetchImpl = fetch) {
  const token = await readLinkToken(workspaceId)
  if (!token) throw new TeamError(404, 'not_connected', 'Pikat belum tersambung untuk workspace ini.')
  const { rows, complete } = await allInboxRows(workspaceId)
  if (!rows.length) return { reported: 0 }
  const { snapshotDate, capturedAt, rows: auth } = await activeSparkAuth(workspaceId)
  const authOf = new Map(auth.map(a => [String(a.item_id), a]))
  const ikatanOf = capturedAt ? await ikatanSejak(workspaceId, capturedAt) : new Map()
  const nowMs = Date.now()
  const items = rows.map(r => statusForPikat(r, authOf.get(String(r.video_id)), nowMs,
    { snapshotDate, capturedAt, ikatan: ikatanOf.get(String(r.video_id)) || null }))

  let since = null
  for (const part of chunk(items, LAPOR_PER_KIRIM)) {
    const j = await postPikat(token, '/api/v1/selleros/spark-status', { items: part }, fetchImpl)
    since ||= j?.reportedAt || null
  }
  // Kotak terpotong (> BACA_MAKS) = laporan tak lengkap → jangan bersihkan apa pun.
  let dibersihkan = null
  if (since && complete) {
    const panen = panenItems(auth)
    if (panen.length) await postPikat(token, '/api/v1/selleros/spark-harvest', { items: panen }, fetchImpl)
    const j = await postPikat(token, '/api/v1/selleros/spark-status', { items: [], fullSync: { since } }, fetchImpl)
    dibersihkan = Number.isFinite(j?.cleared) ? j.cleared : null
  }
  return { reported: items.length, dibersihkan }
}

// ── F3 panen kode & F4 permintaan kode ──────────────────────────────────────
// Dikirim tiap tarikan. Keduanya dihitung dari data yang SUDAH dimiliki worker
// harian (gmvmax_spark_auth & gmvmax_creatives) — tak ada panggilan TikTok baru.
// Hanya potret akun aktif: kode/otorisasi akun lama tak boleh dipanen, dan video
// yang hanya terikat di akun lama tetap boleh dimintakan kodenya.
// F3: otorisasi akun aktif yang membawa kode → dikirim ke Pikat (spark-harvest).
export function panenItems(auth) {
  return (auth || []).filter(a => a.auth_code && (a.ad_auth_status === 'AUTHORIZED' || a.ad_auth_status === 'EXPIRED'))
    .map(a => ({ videoId: String(a.item_id), sparkCode: a.auth_code, authEndTime: a.auth_end_time || null, status: a.ad_auth_status }))
}

async function latestSparkAuth(workspaceId) {
  return (await activeSparkAuth(workspaceId)).rows
}

// F4 (keputusan user 30 Sep 2026): yang diminta ke kreator HANYA video yang tim Ads
// klik "Minta kode" — baris pipeline gmvmax_boost berstatus 'diminta' — dan belum
// terotorisasi di ad account. Bukan lagi semua video afiliasi yang berbelanja.
//
// Perpanjangan (3 Des 2026): video yang MASIH terotorisasi tapi habis ≤ RENEW_DAYS
// hari boleh ditagih juga — `authorizedIds` cukup berisi otorisasi yang masih
// lama berlaku (lihat stableAuthorizedIds), dan `expiring` (video → tanggal habis)
// membuat pesan ke kreator berbunyi "perpanjang", bukan "kode baru".
export const RENEW_DAYS = 7
const tglWib = (iso) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' })

export function planRequests(pipeline, authorizedIds, expiring = new Map()) {
  return pipeline
    .filter(b => b.status === 'diminta' && /^\d{8,25}$/.test(String(b.video_id || '')) && !authorizedIds.has(String(b.video_id)))
    .map(b => {
      const habis = expiring.get(String(b.video_id))
      return {
        videoId: String(b.video_id),
        detail: (habis ? `Perpanjang otorisasi (habis ${tglWib(habis)}) · diminta tim Ads ${tglWib(b.created_at)}` : `Diminta tim Ads ${tglWib(b.created_at)}`) +
          (b.roas != null ? ` · ROAS ${Number(b.roas).toFixed(1).replace('.', ',')}x saat diminta` : ''),
      }
    })
}

/** Otorisasi AKTIF yang masih berlaku > RENEW_DAYS hari, plus peta yang hampir habis. */
export function stableAuthorizedIds(auth, nowMs = Date.now()) {
  const batas = nowMs + RENEW_DAYS * 86400000
  const stable = new Set(), expiring = new Map()
  for (const a of auth || []) {
    if (a.ad_auth_status !== 'AUTHORIZED') continue
    const end = Date.parse(a.auth_end_time || '')
    if (Number.isFinite(end) && end <= batas) expiring.set(String(a.item_id), a.auth_end_time)
    else stable.add(String(a.item_id))
  }
  return { stable, expiring }
}

async function postPikat(token, path, body, fetchImpl) {
  const r = await fetchImpl(`${pikatBaseUrl()}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await r.text()
  if (r.status === 401) throw new TeamError(401, 'pikat_token_rejected', 'Token Pikat ditolak — buat token baru di Pikat.')
  if (!r.ok) throw new TeamError(502, 'pikat_error', `Pikat membalas ${r.status} (${path}).`)
  try { return text.trim() ? JSON.parse(text) : {} } catch { return {} }
}

export async function harvestAndRequest(workspaceId, fetchImpl = fetch) {
  const token = await readLinkToken(workspaceId)
  if (!token) throw new TeamError(404, 'not_connected', 'Pikat belum tersambung untuk workspace ini.')
  const ws = encodeURIComponent(workspaceId)
  const auth = await latestSparkAuth(workspaceId)
  // "Terpasang" = otorisasi aktif yang masih lama berlaku. Yang habis ≤7 hari
  // dianggap belum beres: boleh ditagih perpanjangannya (lihat planRequests).
  const { stable: aktifIds, expiring } = stableAuthorizedIds(auth)

  // F3: kode aktif mengisi video Pikat yang kodenya kosong / ditolak; kode EXPIRED
  // hanya menandai video Pikat yang cocok sebagai Kedaluwarsa (tak mengisi kode).
  const panen = panenItems(auth)
  const hasilPanen = panen.length ? await postPikat(token, '/api/v1/selleros/spark-harvest', { items: panen }, fetchImpl) : { cocok: 0, diisi: 0 }

  // F4: set penuh dari pipeline "Minta kode" (kosong pun dikirim — menghapus yang sudah beres).
  const pipeline = await service(
    `gmvmax_boost?workspace_id=eq.${ws}&status=in.(diminta,ada_kode)&select=video_id,status,roas,created_at&limit=1000`
  ) || []
  const minta = planRequests(pipeline, aktifIds, expiring)
  const hasilMinta = await postPikat(token, '/api/v1/selleros/spark-requests', { items: minta }, fetchImpl)

  // Nasib tiap video di Pikat → kolom pikat_status pipeline (0067). Kolom belum ada =
  // dilewati diam-diam; label di Pipeline boost baru muncul setelah migrasi.
  const perVideo = Array.isArray(hasilMinta?.perVideo) ? hasilMinta.perVideo : []
  if (perVideo.length) {
    const cekIso = new Date().toISOString()
    await Promise.all(perVideo.map(v => service(
      `gmvmax_boost?workspace_id=eq.${ws}&video_id=eq.${encodeURIComponent(v.videoId)}`,
      { method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ pikat_status: v.hasil, pikat_kreator: v.kreator || null, pikat_checked_at: cekIso }) }
    ).catch(() => {})))
  }

  // Video diminta yang ternyata SUDAH berkode di Pikat → masuk kotak (tim Ads mengajukan ke
  // lonceng) dan pipeline maju ke "Kode tersedia" dengan kodenya.
  let sudahBerkode = 0
  const berKode = Array.isArray(hasilMinta?.berKode) ? hasilMinta.berKode : []
  if (berKode.length) {
    const nowIso = new Date().toISOString()
    const plan = await mergeIntoInbox(workspaceId, berKode, nowIso)
    sudahBerkode = plan.baru + plan.berubah
    await Promise.all(berKode.map(k => service(
      `gmvmax_boost?workspace_id=eq.${ws}&video_id=eq.${encodeURIComponent(k.videoId)}&status=eq.diminta`,
      { method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ status: 'ada_kode', boost_code: k.sparkCode, updated_at: nowIso }) }
    ).catch(() => {})))
  }
  // Pipeline yang videonya sudah terotorisasi di ad account → "Terpasang (Ads)".
  const terpasang = pipeline.filter(b => aktifIds.has(String(b.video_id)))
  if (terpasang.length) {
    await service(
      `gmvmax_boost?workspace_id=eq.${ws}&status=in.(diminta,ada_kode)&video_id=in.(${terpasang.map(b => b.video_id).join(',')})`,
      { method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ status: 'terpasang', updated_at: new Date().toISOString() }) }
    ).catch(() => {})
  }
  return {
    panen: hasilPanen, diminta: hasilMinta?.diminta ?? null, sudahBerkode,
    bukanPikat: hasilMinta?.tidakDikenal ?? null, terpasang: terpasang.length,
  }
}

export async function connectLink(workspaceId, userId, token, fetchImpl = fetch) {
  const t = String(token || '').trim()
  if (!/^psl_[A-Za-z0-9_-]{20,}$/.test(t)) {
    throw new TeamError(400, 'invalid_token', 'Token Pikat harus berawalan psl_ — salin dari Pikat → License Key → Sambungan SellerOS.')
  }
  // Uji dulu: token yang ditolak Pikat tak boleh tersimpan sebagai "tersambung".
  const feed = await fetchPikatCodes(t, { days: 1, limit: 1 }, fetchImpl)
  const nowIso = new Date().toISOString()
  await service('pikat_links?on_conflict=workspace_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      workspace_id: workspaceId, token: t, token_hint: t.slice(-4),
      pikat_workspace_id: feed.workspace?.id ?? null,
      pikat_workspace_name: feed.workspace?.name ?? null,
      connected_by: userId, connected_at: nowIso, last_error: null, updated_at: nowIso,
    }),
  })
  return { pikat: feed.workspace || null }
}

export async function disconnectLink(workspaceId) {
  await service(`pikat_links?workspace_id=eq.${encodeURIComponent(workspaceId)}`, {
    method: 'DELETE', headers: { Prefer: 'return=minimal' },
  })
}
