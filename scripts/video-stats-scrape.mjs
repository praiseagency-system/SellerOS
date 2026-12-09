// Pengambil harian statistik publik video TikTok → public.gmvmax_video_stats (0074).
//
// Kenapa: GMV Max hanya melaporkan TAYANGAN IKLAN per hari. Total views sejak
// upload hanya ada untuk video kreator Pikat (Pikat men-scrape-nya). Video akun
// toko sendiri / kreator non-Pikat tak punya sumber — padahal di Brand
// Consideration justru sering yang teratas (3 Des 2026: satu kandidat 1,1 jt
// views, tayangan iklannya di rentang terpilih hanya ±1.900).
//
// Jalan di Mac yang menjalankan sync GMV Max (gmvmax-daily-sync.sh, NON-FATAL):
// dari server Vercel TikTok sering menahan statistik, dari IP rumahan tidak.
// Hanya membaca halaman PUBLIK video; tak login, tak memakai token apa pun.
//
// Kandidat: video beriklan di 14 snapshot terakhir tiap workspace dengan
// tayangan iklan ≥ MIN_IMP, urut tayangan terbesar; statistik yang masih segar
// (< FRESH_DAYS) dilewati. Jeda acak 1,5–3 dtk; berhenti setelah beberapa kali
// beruntun diblokir (captcha) supaya tak memancing pemblokiran lebih keras.
//
// Pakai:  node scripts/video-stats-scrape.mjs [--dry-run] [--max=250] [--ids=1,2,3]
// Butuh:  .env.local (VITE_SUPABASE_URL) & .env.sync.local (SUPABASE_SECRET_KEY).
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseTikTokStats } from '../src/utils/tiktokStats.js'
import { withRetry, isRetryableStatus } from '../src/utils/netRetry.js'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const arg = (k) => process.argv.find(a => a === `--${k}` || a.startsWith(`--${k}=`))
const argVal = (k, d) => { const a = arg(k); return a && a.includes('=') ? a.split('=').slice(1).join('=') : d }
const DRY = !!arg('dry-run')
const MAX = Math.max(1, Number(argVal('max', process.env.VIDEO_STATS_MAX || 250)))
const IDS = argVal('ids', null)
const MIN_IMP = Number(process.env.VIDEO_STATS_MIN_IMP || 300)
const FRESH_DAYS = 3, NOTFOUND_DAYS = 14, SNAPSHOTS = 14, MAX_BLOCKED = 4, MAX_DB_FAIL = 3
const emit = (o) => process.stdout.write(JSON.stringify({ ts: new Date().toISOString(), event: 'VIDEO_STATS', ...o }) + '\n')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

function parseEnv(file) {
  const p = join(REPO, file)
  if (!existsSync(p)) return {}
  return Object.fromEntries(readFileSync(p, 'utf8').split('\n').map(l => l.trim())
    .filter(l => l && !l.startsWith('#') && l.includes('='))
    .map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')] }))
}
const env = { ...parseEnv('.env.local'), ...parseEnv('.env.sync.local'), ...process.env }
const URL_ = env.SUPABASE_URL || env.VITE_SUPABASE_URL, KEY = env.SUPABASE_SECRET_KEY
if (!URL_ || !KEY) { emit({ state: 'NO_ENV' }); process.exit(3) }

// Galat jaringan sesaat / 429/502–504 diulang (laptop baru bangun — 9 Des 2026
// satu ECONNRESET mematikan seluruh run). Semua panggilan idempoten: GET, atau
// upsert merge-duplicates.
async function service(path, init = {}) {
  return withRetry(async () => {
    const r = await fetch(`${URL_}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers || {}) },
      signal: AbortSignal.timeout(30000),
    })
    const t = await r.text()
    if (!r.ok) throw Object.assign(new Error(`PostgREST ${r.status}: ${t.slice(0, 160)}`), { retryable: isRetryableStatus(r.status) })
    return t.trim() ? JSON.parse(t) : null
  }, { onRetry: (e, attempt, delay) => emit({ state: 'RETRY', attempt, delay_ms: delay, error: String(e?.cause?.code || e?.message || e).slice(0, 120) }) })
}
const q = encodeURIComponent

// Video beriklan terbanyak tayangan, lintas workspace, 14 snapshot terakhir.
async function candidates() {
  const imps = await service('gmvmax_imports?is_current=eq.true&select=id,workspace_id,snapshot_date&order=snapshot_date.desc&limit=400') || []
  const perWs = new Map()
  for (const i of imps) { const l = perWs.get(i.workspace_id) || []; if (l.length < SNAPSHOTS) l.push(i.id); perWs.set(i.workspace_id, l) }
  const imp = new Map()
  for (const ids of perWs.values()) {
    for (const id of ids) {
      for (let from = 0; ; from += 1000) {
        const rows = await service(`gmvmax_creatives?import_id=eq.${q(id)}&creative_type=eq.Video&impressions=gt.0&select=video_id,impressions&order=id.asc&offset=${from}&limit=1000`) || []
        for (const r of rows) if (r.video_id) imp.set(String(r.video_id), (imp.get(String(r.video_id)) || 0) + Number(r.impressions || 0))
        if (rows.length < 1000) break
      }
    }
  }
  return [...imp.entries()].filter(([id, n]) => n >= MIN_IMP && /^\d{5,25}$/.test(id)).sort((a, b) => b[1] - a[1]).map(([id]) => id)
}

async function skipFresh(ids) {
  const fresh = new Set()
  const now = Date.now()
  for (let i = 0; i < ids.length; i += 200) {
    const rows = await service(`gmvmax_video_stats?video_id=in.(${ids.slice(i, i + 200).join(',')})&select=video_id,status,fetched_at`) || []
    for (const r of rows) {
      const age = (now - Date.parse(r.fetched_at)) / 86400000
      if ((r.status === 'ok' && age < FRESH_DAYS) || (r.status === 'notfound' && age < NOTFOUND_DAYS)) fresh.add(String(r.video_id))
    }
  }
  return ids.filter(id => !fresh.has(id))
}

async function fetchPage(id) {
  const r = await fetch(`https://www.tiktok.com/@i/video/${id}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8', Accept: 'text/html',
    },
    redirect: 'follow', signal: AbortSignal.timeout(20000),
  })
  if (r.status === 404) return { status: 'notfound' }
  if (r.status === 429 || r.status >= 500) return { status: 'blocked' }
  return parseTikTokStats(await r.text())
}

const missingTable = (e) => /PGRST205|gmvmax_video_stats/.test(String(e?.message || e))
const list = IDS ? IDS.split(',').map(s => s.trim()).filter(Boolean) : await candidates()
let pending
try { pending = await skipFresh(list) } catch (e) {
  if (!missingTable(e)) throw e
  emit({ state: 'MIGRATION_MISSING', message: 'tabel gmvmax_video_stats belum ada — jalankan migrasi 0074', candidates: list.length })
  if (!DRY) process.exit(0)
  pending = list
}
const todo = pending.slice(0, MAX)
emit({ state: 'START', candidates: list.length, todo: todo.length, dry: DRY, max: MAX })
if (DRY) { emit({ state: 'DRY_RUN', sample: todo.slice(0, 5) }); process.exit(0) }

const tally = { ok: 0, notfound: 0, blocked: 0, error: 0 }
let blockedRun = 0, dbFailRun = 0, stop = null
for (const [i, id] of todo.entries()) {
  if (i) await sleep(1500 + Math.floor(Math.random() * 1500))
  let s
  try { s = await fetchPage(id) } catch { s = { status: 'error' } }
  tally[s.status]++
  if (s.status === 'blocked') { if (++blockedRun >= MAX_BLOCKED) { stop = 'TOO_MANY_BLOCKED'; break } continue }
  blockedRun = 0
  if (s.status === 'error') continue                 // coba lagi besok, jangan simpan
  const row = { video_id: id, status: s.status, fetched_at: new Date().toISOString() }
  if (s.status === 'ok') Object.assign(row, { views: s.views, likes: s.likes, comments: s.comments, shares: s.shares, saves: s.saves, posted_at: s.postedAt })
  // Gagal simpan (setelah retry) ≠ run gagal: lewati video ini, coba lagi besok.
  // Supabase mati terus-menerus → berhenti, jangan buang waktu ke 250 video.
  try {
    await service('gmvmax_video_stats?on_conflict=video_id', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row),
    })
    dbFailRun = 0
  } catch (e) {
    tally.error++; tally[s.status]--
    emit({ state: 'SAVE_FAILED', video_id: id, error: String(e?.message || e).slice(0, 120) })
    if (++dbFailRun >= MAX_DB_FAIL) { stop = 'DB_UNREACHABLE'; break }
  }
}
emit({ state: stop || 'DONE', ...tally })
process.exit(0)
