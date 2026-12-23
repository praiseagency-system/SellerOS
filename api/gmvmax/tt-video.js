// Spark Ads — proxy READ-ONLY (Vercel serverless). MCP blok CORS dari browser.
// op:'info' → tt_video_info_get (pratinjau video dari auth code, TANPA mengikat)
// op:'list' → tt_video_list_get (daftar post ter-otorisasi ke ad account)
// op:'catalog' → sampul + MP4 semua video yang dibuka TikTok untuk toko ini
// op:'play' → link MP4 sebuah video dari ID-nya (api/_lib/gmvmaxPlay.js)
// Browser kirim access_token miliknya sendiri (RLS owner). TIDAK menyimpan token.

//
// WAJIB sesi Supabase + origin dikenal + batas laju (api/_lib/guard.js).
import { guard, parseBody, selectAsUser } from '../_lib/guard.js'
import { connectionOrRespond } from '../_lib/tiktokToken.js'
import { findPlay, loadCatalog } from '../_lib/gmvmaxPlay.js'
import { requestOfficial, isOfficialAuthError, PERMISSION_DENIED } from '../../src/gmvmax/providers/tiktokOfficial.mjs'

const MCP_URL = 'https://business-api.tiktok.com/open_mcp/tt-ads-mcp-layer'

async function mcpPost(token, body) {
  const res = await fetch(MCP_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  })
  const txt = await res.text()
  let data = null
  try {
    if (txt.trim()) {
      if (txt.includes('data:')) {
        const line = txt.split('\n').find(x => x.startsWith('data:'))
        data = line ? JSON.parse(line.slice(5).trim()) : null
      } else data = JSON.parse(txt)
    }
  } catch { data = null }
  return { status: res.status, data, raw: txt.slice(0, 200) }
}

// Pesan TikTok yang berarti token akses/refresh tak berlaku (bukan auth_code
// spark, yang ditolak dgn pesan lain mis. "Post code is incorrect").
export const isTokenRejection = (msg) => /\b(access|refresh)[ _]?token\b.*\b(expired|invalid|revoked|not exist)/i.test(String(msg || ''))
  || /\binvalid (access|refresh)[ _]?token\b/i.test(String(msg || ''))

// Marketing API resmi. Tanpa retry: jalur ini juga dipakai aksi TULIS.
async function callOfficialTool(official, toolName, params) {
  const { http, payload } = await requestOfficial({ ...official, toolName, params })
  if (isOfficialAuthError(http, payload?.code)) return { error: 'auth', error_description: 'Token Marketing API ditolak — sambungkan ulang API resmi di Pengaturan → Integrasi.', code: payload?.code, http: 401 }
  if (!payload) return { error: 'tiktok_error', error_description: `respons TikTok tak terbaca (${http})`, http: 502 }
  if (payload.code !== 0) {
    const hint = Number(payload.code) === PERMISSION_DENIED ? ' (cek izin app di TikTok for Business Developers)' : ''
    return { error: 'tiktok_error', error_description: `${payload.message || `code ${payload.code}`}${hint}`, code: payload.code, http: 502 }
  }
  return { data: payload.data }
}

// `token` = string (MCP) atau { token, advertiserIds } (API resmi) — keduanya
// berasal dari conn.access_token hasil api/_lib/tiktokToken.js.
// MCP: handshake + tools/call tool_execute.
export async function callBusinessTool(token, toolName, params) {
  if (token && typeof token === 'object') return callOfficialTool(token, toolName, params)
  const init = await mcpPost(token, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'selleros', version: '1' } } })
  if (init.status === 401) return { error: 'auth', error_description: 'Token kedaluwarsa/invalid — perbarui token atau sambungkan ulang.', http: 401 }
  if (init.status !== 200 || !init.data?.result) return { error: 'mcp_init', error_description: `initialize gagal (${init.status})${init.raw ? `: ${init.raw}` : ''}`, http: 502 }
  await mcpPost(token, { jsonrpc: '2.0', method: 'notifications/initialized' })

  const r = await mcpPost(token, { jsonrpc: '2.0', id: Date.now(), method: 'tools/call', params: { name: 'tool_execute', arguments: { tool_name: toolName, params } } })
  if (r.status === 401) return { error: 'auth', error_description: 'Token kedaluwarsa/invalid.', http: 401 }
  const text = r.data?.result?.content?.[0]?.text
  let payload
  try { payload = text ? JSON.parse(text) : null } catch { payload = null }
  if (!payload) return { error: 'mcp_error', error_description: `respons tak terbaca (${r.status})${r.raw ? `: ${r.raw}` : ''}`, http: 502 }
  if (payload.code !== 0) {
    // TikTok kadang menolak TOKEN lewat payload (HTTP 200, code≠0), bukan 401 —
    // mis. "refresh token expired". Itu galat SAMBUNGAN, bukan kode/data yang
    // salah: dulu tercatat tiktok_error sehingga pemeriksa spark mencap ±946
    // kode Asterixsty "tidak valid" (2 Des 2026) padahal kodenya sah.
    if (isTokenRejection(payload.message)) return { error: 'auth', error_description: `Token TikTok ditolak: ${payload.message}`, code: payload.code, http: 401 }
    return { error: 'tiktok_error', error_description: payload.message || `code ${payload.code}`, code: payload.code, http: 502 }
  }
  return { data: payload.data }
}

// Kode dikirim APA ADANYA (hanya dirapikan). Aturan "'+' wajib jadi '%2B'" di dok
// TikTok berlaku untuk parameter QUERY URL; di sini kode berjalan di badan JSON
// tool_execute, jadi '%2B' sampai ke TikTok secara harfiah dan kodenya rusak.
// Terbukti 28 Sep 2026 (tt_video_info_get, kode yang sama): mentah → OK,
// '%2B' → "Post code is incorrect". ±60% kode sah mengandung '+'.
// Karakter tak terlihat (zero-width, BOM) yang ikut tersalin dibuang.
export const sanitizeAuthCode = (code) => String(code || '').replace(/[\u200b-\u200d\u2060\ufeff]/g, '').trim()

export default async function handler(req, res) {
  // Read-only, tapi tetap relai ke MCP TikTok atas nama token pemanggil →
  // butuh sesi. 60/menit menampung paginasi daftar video yang panjang.
  const auth = await guard(req, res, { limit: 60, windowMs: 60_000 })
  if (!auth) return
  try {
    const body = parseBody(req)
    const { op } = body || {}
    // Token diambil server (browser cukup menyebut workspace_id). advertiser_id
    // ikut diambil dari koneksi supaya klien tak bisa menunjuk akun lain.
    const conn = await connectionOrRespond(res, auth.token, body?.workspace_id)
    if (!conn) return
    const access_token = conn.access_token
    const advertiser_id = conn.advertiser_id
    if (!advertiser_id) { res.status(400).json({ error: 'invalid_request', error_description: 'Advertiser belum dipilih (Pengaturan → Integrasi).' }); return }

    if (op === 'info') {
      if (!body.auth_code) { res.status(400).json({ error: 'invalid_request', error_description: 'auth_code wajib untuk op info' }); return }
      const r = await callBusinessTool(access_token, 'tt_video_info_get', {
        advertiser_id: String(advertiser_id), auth_code: sanitizeAuthCode(body.auth_code),
      })
      if (r.error) { res.status(r.http).json(r); return }
      res.status(200).json({ info: r.data })
      return
    }

    if (op === 'catalog') {
      const r = await loadCatalog({
        call: (tool, params) => callBusinessTool(access_token, tool, params),
        advertiserId: String(advertiser_id), storeId: conn.store_id ? String(conn.store_id) : null,
      })
      if (r.error) { res.status(r.http || 502).json(r); return }
      res.setHeader('Cache-Control', 'no-store')
      res.status(200).json({ videos: r.videos })
      return
    }

    // Putar video dari ID. `play: null` = TikTok belum membukanya untuk toko ini.
    if (op === 'play') {
      const videoId = String(body.video_id || '')
      if (!/^\d{8,25}$/.test(videoId)) { res.status(400).json({ error: 'invalid_request', error_description: 'video_id tidak sah' }); return }
      const productId = /^\d{8,25}$/.test(String(body.product_id || '')) ? String(body.product_id) : null
      const r = await findPlay({
        call: (tool, params) => callBusinessTool(access_token, tool, params),
        advertiserId: String(advertiser_id), storeId: conn.store_id ? String(conn.store_id) : null, videoId, productId,
        // Dibaca dengan JWT pemanggil: RLS yang membatasi ke workspace-nya.
        getSparkCode: async () => {
          const rows = await selectAsUser(auth.token, `pikat_spark_inbox?workspace_id=eq.${encodeURIComponent(body.workspace_id)}&video_id=eq.${videoId}&select=spark_code&limit=1`)
          return sanitizeAuthCode(rows?.[0]?.spark_code) || null
        },
      })
      if (r.error) { res.status(r.http || 502).json(r); return }
      res.setHeader('Cache-Control', 'no-store')
      res.status(200).json({ play: r.play })
      return
    }

    if (op === 'list') {
      const r = await callBusinessTool(access_token, 'tt_video_list_get', {
        advertiser_id: String(advertiser_id),
        page: body.page || 1, page_size: Math.min(body.page_size || 50, 50),
        ...(body.keyword ? { keyword: String(body.keyword) } : {}),
      })
      if (r.error) { res.status(r.http).json(r); return }
      res.status(200).json({ list: r.data })
      return
    }

    // Katalog produk eligible GMV Max (utk kelola produk campaign). Paginasi
    // penuh; bc_id di-resolve dari store_list (tak tersimpan di koneksi).
    if (op === 'store_products') {
      const storeId = String(body.store_id || '')
      if (!storeId) { res.status(400).json({ error: 'invalid_request', error_description: 'store_id wajib untuk op store_products' }); return }
      let bcId = null
      const sl = await callBusinessTool(access_token, 'gmv_max_store_list_get', { advertiser_id: String(advertiser_id) })
      if (!sl.error) {
        const store = (sl.data?.store_list || []).find(s => String(s.store_id) === storeId)
        bcId = store?.store_authorized_bc_id || null
      }
      let token = access_token
      const products = []
      for (let page = 1; page <= 10; page++) {
        const fetchPage = () => callBusinessTool(token, 'store_product_get', {
          advertiser_id: String(advertiser_id), store_id: storeId,
          ...(bcId ? { bc_id: bcId } : {}),
          filtering: { ad_creation_eligible: 'GMV_MAX' }, page, page_size: 100,
        })
        let r = await fetchPage()
        // Izin TikTok Shop app belum disetujui (40001) → pakai koneksi MCP lama
        // bila ada. Begitu izinnya turun, jalur ini tak tersentuh lagi.
        if (Number(r.code) === PERMISSION_DENIED && typeof token === 'object') {
          const mcp = await connectionOrRespond(res, auth.token, body.workspace_id, { mcpOnly: true })
          if (!mcp) return
          token = mcp.access_token
          r = await fetchPage()
        }
        if (r.error) { res.status(r.http).json(r); return }
        const items = r.data?.store_products || []
        products.push(...items)
        const totalPage = r.data?.page_info?.total_page ?? 1
        if (page >= totalPage || items.length === 0) break
      }
      res.status(200).json({ products })
      return
    }

    // Daftar sesi boost (Max Delivery / Creative Boost) satu campaign.
    if (op === 'session_list') {
      const campaignId = String(body.campaign_id || '')
      if (!campaignId) { res.status(400).json({ error: 'invalid_request', error_description: 'campaign_id wajib untuk op session_list' }); return }
      const r = await callBusinessTool(access_token, 'campaign_gmv_max_session_list_get', {
        advertiser_id: String(advertiser_id), campaign_id: campaignId,
      })
      if (r.error) { res.status(r.http).json(r); return }
      res.status(200).json({ sessions: r.data?.session_list || [] })
      return
    }

    res.status(400).json({ error: 'invalid_request', error_description: `op tak dikenal: ${op}` })
  } catch (e) {
    res.status(502).json({ error: 'proxy_error', error_description: String(e?.message || e) })
  }
}
