// Video yang cocok untuk BRAND CONSIDERATION (murni). Kriterianya sengaja beda
// dari video penjualan: yang dicari video yang DITONTON dan memancing perhatian,
// bukan ROAS. Video yang belum menjual tapi kuat ditonton justru kandidat utama
// campaign awareness/consideration.
//
// Sinyal (dibanding MEDIAN toko sendiri, di antara video bertayangan cukup):
//   bertahan 6 detik  (vr6s)   — hook berhasil menahan penonton      bobot 0,35
//   ditonton habis    (vr100)  — cerita dinikmati sampai akhir       bobot 0,35
//   CTR                         — penonton tertarik melihat produk    bobot 0,20
//   interaksi organik (Pikat)   — like+komentar+share ÷ views          bobot 0,10
// Sinyal yang tak ada untuk sebuah video dilewati (bobot dibagi ulang). Rasio
// dibatasi 3× supaya satu angka ekstrem tak mendominasi.
//
// Batasan: angka tak bisa membedakan gaya konten (edukasi, review, hard-sell).
// Daftar ini saringan awal; tim tetap menilai isinya.
export const BC_MIN_IMPRESSIONS = 1000
export const BC_MIN_SCORE = 1.25
const W = { hold: 0.35, done: 0.35, ctr: 0.2, er: 0.1 }
const CAP = 3

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
export function median(values) {
  const a = values.filter(v => num(v) !== null).sort((x, y) => x - y)
  if (!a.length) return null
  const m = Math.floor(a.length / 2)
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2
}
const ratio = (x, med) => (num(x) !== null && med > 0 ? Math.min(x / med, CAP) : null)
const kali = (r) => (r >= CAP ? `≥${CAP}× median` : `${r.toFixed(1).replace('.', ',')}× median`)

/** ER organik dari baris kotak Pikat: (like + komentar + share) ÷ views. */
export function engagementOf(row) {
  const v = Number(row?.views)
  if (!(v > 0)) return null
  return ((Number(row.likes) || 0) + (Number(row.comments) || 0) + (Number(row.shares) || 0)) / v
}

/**
 * @param videos       hasil rollupVideos
 * @param o.erByVideo  Map videoId → ER organik (opsional, dari Pikat)
 * @param o.thresholds ambang GMV Max (untuk catatan "belum menjual")
 * @returns { items: [{ video, score, hold, done, ctr, er, reasons, selling }], medians, pool }
 */
export function brandCandidates(videos = [], { erByVideo = new Map(), thresholds = {}, minImpressions = BC_MIN_IMPRESSIONS, minScore = BC_MIN_SCORE, limit = 50 } = {}) {
  const pool = videos.filter(v => (v.lifetime?.impressions || 0) >= minImpressions
    && (num(v.lifetime?.funnel?.vr6s) !== null || num(v.lifetime?.funnel?.vr100) !== null))
  const er = (v) => num(erByVideo.get(String(v.videoId)))
  const med = {
    hold: median(pool.map(v => v.lifetime.funnel?.vr6s)),
    done: median(pool.map(v => v.lifetime.funnel?.vr100)),
    ctr: median(pool.map(v => v.lifetime.ctr)),
    er: median(pool.map(er)),
  }
  const bad = Number(thresholds.roasBad) || 4
  const items = []
  for (const v of pool) {
    const r = {
      hold: ratio(v.lifetime.funnel?.vr6s, med.hold),
      done: ratio(v.lifetime.funnel?.vr100, med.done),
      ctr: ratio(v.lifetime.ctr, med.ctr),
      er: ratio(er(v), med.er),
    }
    let wSum = 0, sSum = 0
    for (const k of Object.keys(W)) if (r[k] !== null) { wSum += W[k]; sSum += W[k] * r[k] }
    if (!wSum) continue
    const score = sSum / wSum
    // Wajib kuat di TONTONAN (hook atau sampai habis) — CTR/ER saja tak cukup.
    const watchStrong = (r.hold ?? 0) >= 1.1 || (r.done ?? 0) >= 1.1
    if (score < minScore || !watchStrong) continue
    const LABEL = { hold: 'bertahan 6 detik', done: 'ditonton habis', ctr: 'CTR', er: 'interaksi organik' }
    const reasons = Object.keys(W).filter(k => r[k] !== null && r[k] >= 1.2)
      .sort((a, b) => r[b] - r[a]).slice(0, 2).map(k => `${LABEL[k]} ${kali(r[k])}`)
    const selling = (v.lifetime.revenue || 0) > 0 && (num(v.lifetime.roas) ?? 0) >= bad
    items.push({
      video: v, score,
      hold: num(v.lifetime.funnel?.vr6s), done: num(v.lifetime.funnel?.vr100), ctr: num(v.lifetime.ctr), er: er(v),
      reasons, selling,
    })
  }
  items.sort((a, b) => b.score - a.score || (b.video.lifetime.impressions - a.video.lifetime.impressions))
  return { items: items.slice(0, limit), total: items.length, medians: med, pool: pool.length }
}
