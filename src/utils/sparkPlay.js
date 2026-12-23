// Aturan putar video spark (murni) — dipakai browser (SparkVideoPlayer) DAN
// server (api/pikat/play.js untuk Pikat), supaya keduanya memutar hal yang sama.
//
// Player embed TikTok menolak video ber-keranjang kuning (layar hitam, macet
// di 00:00). tt_video_info_get mengembalikan `video_info.preview_url`: MP4
// langsung dari CDN TikTok yang bisa diputar di <video> biasa — terbukti
// 19 Des 2026 dengan video affiliate Dasfelix ber-GMV. Link-nya berumur ±24
// jam, jadi diminta saat tombol play diklik dan tidak disimpan.
import { pickItemId } from './sparkPreview.js'

// URL CDN TikTok membawa waktu kedaluwarsanya sendiri sebagai segmen hex
// kedua: https://<host>/<hash 32>/<detik unix hex 8>/video/…
export function expiresAtFromUrl(url) {
  const m = /^https:\/\/[^/]+\/[0-9a-f]{32}\/([0-9a-f]{8})\//i.exec(String(url || ''))
  if (!m) return null
  const s = parseInt(m[1], 16)
  return Number.isFinite(s) && s > 0 ? new Date(s * 1000).toISOString() : null
}

// Respons tt_video_info_get → data putar. Kode yang ternyata milik video lain
// ditolak: memutar video yang berbeda dari yang diklik lebih buruk daripada
// tidak memutar apa pun.
export function playFromInfo(info, videoId) {
  const itemId = String(pickItemId(info) || '')
  if (videoId && itemId && itemId !== String(videoId)) {
    return { ok: false, error: 'mismatch', error_description: `Kode spark ini milik video ${itemId}, bukan ${videoId}.` }
  }
  const v = info?.video_info || {}
  if (!v.preview_url) {
    return { ok: false, error: 'no_video', error_description: 'TikTok tidak mengirim file video untuk kode ini.' }
  }
  return {
    ok: true,
    video_url: v.preview_url,
    poster_url: v.poster_url || null,
    duration: Number(v.duration) || null,
    width: Number(v.width) || null,
    height: Number(v.height) || null,
    item_id: itemId || null,
    expires_at: expiresAtFromUrl(v.preview_url),
  }
}
