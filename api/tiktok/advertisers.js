// Enumerasi advertiser/toko yang dilihat token — Vercel serverless.
// MCP tt-ads (Streamable-HTTP) blok CORS dari browser → panggil server-side.
// Browser kirim access_token miliknya sendiri (boleh ia baca via RLS owner);
// fungsi ini panggil tool `auth_advertiser_get` lalu balikin {advertiser_id,name}.
// TIDAK menyimpan token.
//
// WAJIB sesi Supabase + origin dikenal + batas laju (api/_lib/guard.js).
// Sebelumnya siapa pun bisa memakai endpoint ini sebagai relai ke MCP TikTok.
import { guard, parseBody } from '../_lib/guard.js'
import { connectionOrRespond } from '../_lib/tiktokToken.js'
import { callBusinessTool } from '../gmvmax/tt-video.js'

export default async function handler(req, res) {
  // Enumerasi advertiser dipanggil beberapa kali saat menyambung akun →
  // 20 per menit cukup lapang, tetap membatasi relai massal.
  const auth = await guard(req, res, { limit: 20, windowMs: 60_000 })
  if (!auth) return
  try {
    const body = parseBody(req)
    // Browser tak lagi mengirim token — cukup sebut workspace-nya, server yang
    // mengambil (dan menyegarkan) token setelah kepemilikan terbukti.
    const conn = await connectionOrRespond(res, auth.token, body?.workspace_id)
    if (!conn) return
    const r = await callBusinessTool(conn.access_token, 'auth_advertiser_get', {})
    if (r.error) { res.status(r.http).json(r); return }

    const list = (r.data?.list || []).map(x => ({ advertiser_id: x.advertiser_id, advertiser_name: x.advertiser_name }))
    res.status(200).json({ advertisers: list })
  } catch (e) {
    res.status(502).json({ error: 'proxy_error', error_description: String(e?.message || e) })
  }
}
