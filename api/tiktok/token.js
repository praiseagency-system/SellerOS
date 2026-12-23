// Sambung & putuskan TikTok Marketing API resmi untuk satu workspace.
//   { action: 'connect', auth_code, workspace_id }  → tukar kode, simpan token
//   { action: 'disconnect', workspace_id }          → hapus koneksi
// Token dan app secret tak pernah dikirim ke browser.
//
// WAJIB sesi Supabase (header Authorization: Bearer <JWT>) + origin dikenal +
// batas laju — lihat api/_lib/guard.js.
import { guard, parseBody } from '../_lib/guard.js'
import { connectOfficialServerSide, disconnectServerSide, isTokenError } from '../_lib/tiktokToken.js'

export default async function handler(req, res) {
  // Menyambung akun itu jarang: 10 per menit sudah longgar.
  const auth = await guard(req, res, { limit: 10, windowMs: 60_000 })
  if (!auth) return
  try {
    const body = parseBody(req) || {}
    if (body.action === 'disconnect') {
      await disconnectServerSide(auth.token, body.workspace_id)
      res.status(200).json({ ok: true })
      return
    }
    if (body.action !== 'connect' || !body.auth_code) {
      res.status(400).json({ error: 'invalid_request', error_description: 'Permintaan tidak dikenal. Muat ulang halaman lalu coba lagi.' })
      return
    }
    res.status(200).json({ ok: true, ...await connectOfficialServerSide(auth.token, body.workspace_id, body.auth_code) })
  } catch (e) {
    if (isTokenError(e)) res.status(e.http).json({ error: e.error, error_description: e.description })
    else res.status(502).json({ error: 'proxy_error', error_description: String(e?.message || e) })
  }
}
