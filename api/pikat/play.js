// POST /api/pikat/play — link MP4 untuk memutar video spark di Pikat.
//
// Dipanggil SERVER Pikat (bukan browser), ditandatangani dengan kunci turunan
// token sambungan Pikat — lihat api/_lib/pikatPlay.js. Tanpa sesi Supabase,
// jadi gerbangnya bukan guard(): tanda tangan yang menentukan workspace, dan
// workspace itulah yang token TikTok Ads-nya dipakai.
//
//   header  X-Pikat-Key-Id, X-Pikat-Signature
//   body    { video_id, spark_code, ts }
//   200     { video_url, poster_url, duration, width, height, item_id, expires_at }
//
// READ-ONLY: hanya tt_video_info_get. Tak mengikat kode, tak membuat iklan.
import { parseBody, rateLimited, clientIp } from '../_lib/guard.js'
import { service } from '../_lib/team.js'
import { resolveConnectionTrusted, isTokenError } from '../_lib/tiktokToken.js'
import { callBusinessTool, sanitizeAuthCode } from '../gmvmax/tt-video.js'
import { findLinkByKeyId, verifyPlay, playFromInfo, mapTikTokError } from '../_lib/pikatPlay.js'

const header = (req, name) => {
  const v = req.headers?.[name]
  return Array.isArray(v) ? v[0] : v
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed' }); return }

  // Saringan kasar sebelum menyentuh database: tebakan key id beruntun dari
  // satu alamat berhenti di sini.
  if (rateLimited(`pikat-play-ip:${clientIp(req)}`, { limit: 120, windowMs: 60_000 })) {
    res.status(429).json({ error: 'rate_limited' }); return
  }

  const body = parseBody(req) || {}
  const videoId = String(body.video_id || '')
  const sparkCode = sanitizeAuthCode(body.spark_code)
  const ts = Number(body.ts)
  if (!/^\d{8,25}$/.test(videoId) || !sparkCode || !Number.isInteger(ts)) {
    res.status(400).json({ error: 'invalid_request', error_description: 'video_id, spark_code, dan ts wajib.' }); return
  }

  const keyId = String(header(req, 'x-pikat-key-id') || '')
  const signature = String(header(req, 'x-pikat-signature') || '')
  try {
    const links = await service('pikat_links?select=workspace_id,token')
    const link = findLinkByKeyId(keyId, Array.isArray(links) ? links : [])
    // "Sambungan tak dikenal" dan "tanda tangan salah" sengaja berjawaban sama.
    if (!link || !verifyPlay(link.key, signature, { ts, videoId, sparkCode: body.spark_code })) {
      res.status(401).json({ error: 'unauthorized', error_description: 'Tanda tangan Pikat tidak sah atau sambungan sudah diganti.' }); return
    }
    // tt-video dibatasi TikTok; satu klik = satu panggilan, 60/menit per sambungan longgar.
    if (rateLimited(`pikat-play:${keyId}`, { limit: 60, windowMs: 60_000 })) {
      res.status(429).json({ error: 'rate_limited' }); return
    }

    let conn
    try {
      conn = await resolveConnectionTrusted(link.workspaceId)
    } catch (e) {
      if (isTokenError(e)) {
        res.status(e.http === 404 ? 409 : 503).json({ error: 'tiktok_not_connected', error_description: e.description || e.message }); return
      }
      throw e
    }
    if (!conn.advertiser_id) {
      res.status(409).json({ error: 'tiktok_not_connected', error_description: 'Advertiser TikTok belum dipilih di SellerOS.' }); return
    }

    const r = await callBusinessTool(conn.access_token, 'tt_video_info_get', {
      advertiser_id: String(conn.advertiser_id), auth_code: sparkCode,
    })
    if (r.error) {
      const m = mapTikTokError(r)
      res.status(m.http).json({ error: m.error, error_description: m.error_description }); return
    }
    const play = playFromInfo(r.data, videoId)
    if (!play.ok) {
      res.status(play.error === 'mismatch' ? 409 : 404).json({ error: play.error, error_description: play.error_description }); return
    }
    const { video_url, poster_url, duration, width, height, item_id, expires_at } = play
    res.status(200).json({ video_url, poster_url, duration, width, height, item_id, expires_at })
  } catch (e) {
    res.status(502).json({ error: 'play_failed', error_description: String(e?.description || e?.message || e).slice(0, 200) })
  }
}
