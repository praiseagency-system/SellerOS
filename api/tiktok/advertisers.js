// Pilihan akun iklan & toko untuk Pengaturan → Integrasi.
//   { workspace_id }                 → { advertisers: [{ advertiser_id, advertiser_name }] }
//   { workspace_id, advertiser_id }  → { stores: [{ store_id, store_name, available }] }
//
// WAJIB sesi Supabase + origin dikenal + batas laju (api/_lib/guard.js). Browser
// cukup menyebut workspace-nya; token diambil server setelah kepemilikan terbukti.
import { guard, parseBody } from '../_lib/guard.js'
import { connectionOrRespond } from '../_lib/tiktokToken.js'
import { callBusinessTool } from '../gmvmax/tt-video.js'

export default async function handler(req, res) {
  const auth = await guard(req, res, { limit: 20, windowMs: 60_000 })
  if (!auth) return
  try {
    const body = parseBody(req)
    const conn = await connectionOrRespond(res, auth.token, body?.workspace_id)
    if (!conn) return

    if (body.advertiser_id) {
      const r = await callBusinessTool(conn.access_token, 'gmv_max_store_list_get', { advertiser_id: String(body.advertiser_id) })
      if (r.error) { res.status(r.http).json(r); return }
      res.status(200).json({ stores: (r.data?.store_list || []).map(s => ({
        store_id: String(s.store_id), store_name: s.store_name || null, available: s.is_gmv_max_available !== false,
      })) })
      return
    }

    const r = await callBusinessTool(conn.access_token, 'auth_advertiser_get', {})
    if (r.error) { res.status(r.http).json(r); return }
    const list = (r.data?.list || []).map(x => ({ advertiser_id: x.advertiser_id, advertiser_name: x.advertiser_name }))
    res.status(200).json({ advertisers: list })
  } catch (e) {
    res.status(502).json({ error: 'proxy_error', error_description: String(e?.message || e) })
  }
}
