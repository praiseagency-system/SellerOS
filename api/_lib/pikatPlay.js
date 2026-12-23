// Putar video spark dari Pikat (19 Des 2026) — lihat src/utils/sparkPlay.js
// untuk alasan memakai preview_url tt_video_info_get. Tool itu butuh token
// TikTok Ads milik SellerOS, jadi Pikat meminta lewat sini.
//
// Arah panggilannya kebalikan dari sambungan biasa: server PIKAT memanggil
// SellerOS. Kunci bersamanya diturunkan dari token sambungan `psl_…` yang
// sudah ada, supaya tak ada rahasia baru yang harus disetel di dua tempat:
//
//   kunci  = sha256(token)  → SellerOS menghitungnya dari token di pikat_links;
//                              Pikat sudah menyimpan nilai yang sama sebagai
//                              SellerOsLink.tokenHash.
//   key id = sha256("kid:" + kunci)[0..32] → menunjuk sambungan TANPA
//                              membocorkan kunci di header.
//   tanda  = HMAC-SHA256(kunci, "v1\n<ts>\n<video_id>\n<spark_code>")
//
// Token dicabut di Pikat → tak ada baris aktif yang menandatangani → permintaan
// berhenti. Token diganti di SellerOS → key id berubah ikut.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export const PLAY_SIG_VERSION = 'v1'
// Jam dua server (Railway ↔ Vercel) boleh selisih sedikit; tanda tangan lebih
// tua dari ini ditolak supaya permintaan yang tersadap tak bisa diulang lama.
export const MAX_SKEW_S = 300

const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex')

export const keyFromLinkToken = (token) => sha256(token)
export const keyIdOf = (key) => sha256(`kid:${key}`).slice(0, 32)

export function signPlay(key, { ts, videoId, sparkCode }) {
  return createHmac('sha256', key)
    .update(`${PLAY_SIG_VERSION}\n${ts}\n${videoId}\n${sparkCode}`)
    .digest('hex')
}

export function verifyPlay(key, signature, payload, nowS = Math.floor(Date.now() / 1000)) {
  const ts = Number(payload?.ts)
  if (!Number.isInteger(ts) || Math.abs(nowS - ts) > MAX_SKEW_S) return false
  const sig = String(signature || '')
  if (!/^[0-9a-f]{64}$/.test(sig)) return false
  const expected = signPlay(key, payload)
  return timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'))
}

// Cari sambungan yang key id-nya cocok. `links` = baris pikat_links
// { workspace_id, token }. Balik { workspaceId, key } atau null.
export function findLinkByKeyId(keyId, links) {
  if (!/^[0-9a-f]{32}$/.test(String(keyId || ''))) return null
  for (const l of links || []) {
    if (!l?.token) continue
    const key = keyFromLinkToken(l.token)
    if (keyIdOf(key) === keyId) return { workspaceId: l.workspace_id, key }
  }
  return null
}

// Bentuk data putar (link MP4, poster, kedaluwarsa) diatur di satu tempat
// bersama browser SellerOS.
export { playFromInfo, expiresAtFromUrl } from '../../src/utils/sparkPlay.js'

// Galat tt_video_info_get → status HTTP untuk Pikat. 40110 = kode spark
// kedaluwarsa (bukan galat sambungan) — Pikat menampilkannya apa adanya.
export function mapTikTokError(r) {
  if (r?.error === 'auth') return { http: 503, error: 'tiktok_not_connected', error_description: 'Sambungan TikTok Ads di SellerOS perlu diperbarui.' }
  if (Number(r?.code) === 40110) return { http: 410, error: 'spark_expired', error_description: 'Kode spark sudah kedaluwarsa. Minta kode baru ke kreator.' }
  return { http: 502, error: 'tiktok_error', error_description: r?.error_description || 'TikTok menolak permintaan.' }
}
