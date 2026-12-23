// Statistik publik video TikTok dari HTML halaman video (murni, teruji).
// Dipakai pengambil harian scripts/video-stats-scrape.mjs (jalan di Mac yang
// menjalankan sync GMV Max — IP rumahan; dari server Vercel TikTok sering
// menahan statistik). Polanya sama dengan src/lib/tiktok-scraper.ts Pikat:
// objek itemStruct di <script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">, nilai
// diambil yang terbesar dari stats & statsV2 (statsV2 berupa string).
const num = (x, y) => Math.max(parseInt(String(x ?? '0'), 10) || 0, parseInt(String(y ?? '0'), 10) || 0)

/**
 * → { status: 'ok', views, likes, comments, shares, saves, postedAt }
 *   | { status: 'blocked' }   halaman captcha/login, atau halaman termuat tanpa statistik
 *   | { status: 'notfound' }  video dihapus/privat
 *   | { status: 'error' }     bentuk halaman tak dikenali
 */
export function parseTikTokStats(html) {
  const h = String(html || '')
  if (/secsdk-captcha|captcha[-_]?verify|verify_center|\/login(?:[/?"#]|$)/i.test(h)) return { status: 'blocked' }
  const m = h.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/)
  if (!m) return { status: 'error' }
  let j
  try { j = JSON.parse(m[1]) } catch { return { status: 'error' } }
  const detail = j?.__DEFAULT_SCOPE__?.['webapp.video-detail']
  const it = detail?.itemInfo?.itemStruct
  if (!it) {
    // statusCode 10204/10216 dsb. = video tak ada / privat.
    return detail && detail.statusCode && detail.statusCode !== 0 ? { status: 'notfound' } : { status: 'error' }
  }
  // Video khusus iklan (bukan postingan publik): TikTok mengembalikan itemStruct
  // KERANGKA — id ada, tapi tanpa stats/statsV2, tanpa author, createTime "0".
  // Statistiknya memang tak pernah publik → notfound (dicek ulang 14 hari lagi),
  // BUKAN blocked. Dulu dicap blocked: tak pernah disimpan, selalu di puncak
  // antrean (tayangan iklannya terbesar) dan 4 di antaranya cukup menghentikan
  // run tiap pagi (MAX_BLOCKED) — 9 Des 2026: 0 video diperbarui.
  if (!it.stats && !it.statsV2 && !it.author && !(Number(it.createTime) > 0)) return { status: 'notfound', reason: 'hidden' }
  const a = it.stats || {}, b = it.statsV2 || {}
  const out = {
    status: 'ok',
    views: num(a.playCount, b.playCount),
    likes: num(a.diggCount, b.diggCount),
    comments: num(a.commentCount, b.commentCount),
    shares: num(a.shareCount, b.shareCount),
    saves: num(a.collectCount, b.collectCount),
    postedAt: Number(it.createTime) > 0 ? new Date(Number(it.createTime) * 1000).toISOString() : null,
  }
  if (!out.views && !out.likes && !out.comments && !out.shares) return { status: 'blocked' }  // statistik ditahan
  return out
}

/** ER organik (like + komentar + share) ÷ views; null bila views 0. */
export const engagementFromStats = (s) => (s && s.views > 0 ? ((s.likes || 0) + (s.comments || 0) + (s.shares || 0)) / s.views : null)
