// TikTok Marketing API RESMI (business-api.tiktok.com/open_api/v1.3) — pengganti
// lapisan MCP tt-ads-mcp-layer. Nama tool & parameternya SAMA dengan MCP (lapisan
// MCP hanya membungkus endpoint ini), jadi engine dan api/ tak perlu berubah:
// cukup tool → {method, path}.
//
// Beda yang penting:
//   - Token jangka panjang, TIDAK kedaluwarsa (tak ada refresh). Hanya mati bila
//     dicabut/di-authorize ulang → code 40105.
//   - Header `Access-Token`, bukan `Authorization: Bearer`.
//   - GET: parameter di query, objek/array di-JSON-kan. auth_code yang memuat '+'
//     otomatis jadi %2B lewat URLSearchParams — jangan di-encode sendiri.
import { withTiktokRetry } from './tiktokRetry.mjs'

export const OFFICIAL_BASE_URL = 'https://business-api.tiktok.com/open_api/v1.3'

const GET = 'GET', POST = 'POST'
export const OFFICIAL_ENDPOINTS = Object.freeze({
  gmv_max_store_list_get: [GET, '/gmv_max/store/list/'],
  gmv_max_campaign_get: [GET, '/gmv_max/campaign/get/'],
  gmv_max_report_get: [GET, '/gmv_max/report/get/'],
  gmv_max_bid_recommend_get: [GET, '/gmv_max/bid/recommend/'],
  gmv_max_identity_get: [GET, '/gmv_max/identity/get/'],
  gmv_max_video_get: [GET, '/gmv_max/video/get/'],
  gmv_max_exclusive_authorization_get: [GET, '/gmv_max/exclusive_authorization/get/'],
  campaign_gmv_max_info_get: [GET, '/campaign/gmv_max/info/'],
  campaign_gmv_max_session_list_get: [GET, '/campaign/gmv_max/session/list/'],
  campaign_gmv_max_session_get: [GET, '/campaign/gmv_max/session/get/'],
  tt_video_info_get: [GET, '/tt_video/info/'],
  tt_video_list_get: [GET, '/tt_video/list/'],
  store_product_get: [GET, '/store/product/get/'], // scope "TikTok Shop", diajukan 24 Des 2026
  // Tulis — hanya dipakai api/gmvmax/execute.js (di balik approval).
  campaign_gmv_max_update: [POST, '/campaign/gmv_max/update/'],
  campaign_gmv_max_session_create: [POST, '/campaign/gmv_max/session/create/'],
  campaign_gmv_max_session_update: [POST, '/campaign/gmv_max/session/update/'],
  campaign_gmv_max_session_delete: [POST, '/campaign/gmv_max/session/delete/'],
  gmv_max_creative_update: [POST, '/campaign/gmv_max/creative/update/'],
  campaign_status_update: [POST, '/campaign/status/update/'],
  tt_video_authorize_apply: [POST, '/tt_video/authorize/'],
  tt_video_unbind: [POST, '/tt_video/unbind/'],
})

// 40001 = izin (scope) app belum mencakup endpoint ini.
export const PERMISSION_DENIED = 40001

const query = (params) => {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null) continue
    q.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v))
  }
  return q.toString()
}

// Satu panggilan, TANPA retry → { http, payload }. payload null bila bukan JSON.
export async function requestOfficial({ token, advertiserIds = [], toolName, params, fetchImpl = globalThis.fetch }) {
  // Endpoint aslinya (/oauth2/advertiser/get/) mewajibkan app secret. Worker dan
  // endpoint baca tak perlu memegang secret itu: id-nya sudah tersimpan saat
  // connect, tinggal ambil namanya.
  if (toolName === 'auth_advertiser_get') {
    const list = []
    for (let i = 0; i < advertiserIds.length; i += 100) {
      const r = await send(token, GET, '/advertiser/info/', {
        advertiser_ids: advertiserIds.slice(i, i + 100), fields: ['advertiser_id', 'name'],
      }, fetchImpl)
      if (r.payload?.code !== 0) return r
      for (const a of r.payload.data?.list || []) list.push({ advertiser_id: String(a.advertiser_id), advertiser_name: a.name ?? null })
    }
    return { http: 200, payload: { code: 0, message: 'OK', data: { list } } }
  }
  const ep = OFFICIAL_ENDPOINTS[toolName]
  if (!ep) throw new Error(`Tool ${toolName} belum dipetakan ke Marketing API resmi`)
  return send(token, ep[0], ep[1], params, fetchImpl)
}

async function send(token, method, path, params, fetchImpl) {
  const qs = method === GET ? query(params) : ''
  const res = await fetchImpl(`${OFFICIAL_BASE_URL}${path}${qs ? `?${qs}` : ''}`, {
    method,
    headers: { 'Access-Token': token, Accept: 'application/json', ...(method === POST ? { 'Content-Type': 'application/json' } : {}) },
    ...(method === POST ? { body: JSON.stringify(params || {}) } : {}),
  })
  let payload
  try { payload = JSON.parse(await res.text()) } catch { payload = null }
  return { http: res.status, payload }
}

// 40105 = token salah/dicabut; 40102/40104 = kedaluwarsa/kosong.
export const isOfficialAuthError = (http, code) => http === 401 || [40102, 40104, 40105].includes(Number(code))

// Interface identik TikTokMcpProvider.callTool. KHUSUS BACA: worker mengulang
// panggilan yang gagal, dan mengulang aksi tulis bisa menggandakannya.
export class TikTokOfficialApiProvider {
  // loadMcp: () => Promise<TikTokMcpProvider>, cadangan store_product_get selama
  // scope TikTok Shop app belum disetujui.
  constructor({ token, advertiserIds = [], loadMcp, fetchImpl, maxRetries = 4, baseDelayMs = 800, rateLimitDelayMs = 8000 }) {
    if (!token) throw new Error('token Marketing API wajib')
    this.token = token
    this.advertiserIds = advertiserIds.map(String)
    this.loadMcp = loadMcp
    this.fetchImpl = fetchImpl
    this.retry = { maxRetries, baseDelayMs, rateLimitDelayMs }
    this.tokenSource = 'official'
    this.expiresAt = null
    this.attemptsLast = 0
  }

  async callTool(toolName, params) {
    if (toolName === 'store_product_get' && this.loadMcp) {
      if (this.mcp) return this.mcp.callTool(toolName, params)
      try { return await this.callOfficial(toolName, params) } catch (e) {
        if (e.apiCode !== PERMISSION_DENIED) throw e
        this.mcp = await this.loadMcp()
        return this.mcp.callTool(toolName, params)
      }
    }
    return this.callOfficial(toolName, params)
  }

  async callOfficial(toolName, params) {
    if (OFFICIAL_ENDPOINTS[toolName]?.[0] === POST) throw new Error(`${toolName} adalah aksi tulis — tak boleh lewat provider worker`)
    return withTiktokRetry(async (attempt) => {
      this.attemptsLast = attempt + 1
      const { http, payload } = await requestOfficial({ token: this.token, advertiserIds: this.advertiserIds, toolName, params, fetchImpl: this.fetchImpl })
      if (isOfficialAuthError(http, payload?.code)) {
        const e = new Error(`AUTH_EXPIRED: token Marketing API ditolak (${payload?.message || http}). Sambungkan ulang API resmi di website.`)
        e.code = 'AUTH_EXPIRED'; throw e
      }
      if (http === 429) { const e = new Error(`${toolName}: rate limit (429)`); e.rateLimited = true; throw e }
      if (!payload) throw new Error(`${toolName}: respons bukan JSON (${http})`)
      if (payload.code !== 0) throw apiError(toolName, payload)
      return payload.data
    }, { ...this.retry, label: toolName })
  }
}

function apiError(toolName, payload) {
  const e = new Error(`${toolName} code=${payload.code}: ${payload.message}`)
  e.code = 'TIKTOK_API_ERROR'
  e.apiCode = Number(payload.code)
  if (payload.code === 40100 || /rate limit|qps|too many|too frequent/i.test(payload.message || '')) e.rateLimited = true
  else if (Number(payload.code) < 50000) e.nonRetryable = true // 4xxxx = salah permintaan; 5xxxx = gangguan TikTok
  return e
}
