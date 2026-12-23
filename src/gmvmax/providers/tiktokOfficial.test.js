import { describe, it, expect, vi } from 'vitest'
import { requestOfficial, TikTokOfficialApiProvider, OFFICIAL_ENDPOINTS } from './tiktokOfficial.mjs'
import { loadTiktokProvider } from './loadProvider.mjs'
import { TikTokMcpProvider } from './tiktokMcp.mjs'

const reply = (body, status = 200) => ({ status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) })
const fast = { baseDelayMs: 0, rateLimitDelayMs: 0 }

describe('requestOfficial', () => {
  it('GET: objek jadi JSON, "+" pada auth_code jadi %2B, token hanya di header', async () => {
    const f = vi.fn(async () => reply({ code: 0, data: {} }))
    await requestOfficial({ token: 'rahasia', toolName: 'gmv_max_campaign_get', params: { advertiser_id: '1', filtering: { store_ids: ['9'] }, page: undefined }, fetchImpl: f })
    const [url, init] = f.mock.calls[0]
    const u = new URL(url)
    expect(u.pathname).toBe('/open_api/v1.3/gmv_max/campaign/get/')
    expect(JSON.parse(u.searchParams.get('filtering'))).toEqual({ store_ids: ['9'] })
    expect(u.searchParams.has('page')).toBe(false)
    expect(init.headers['Access-Token']).toBe('rahasia')
    expect(url).not.toContain('rahasia')

    await requestOfficial({ token: 't', toolName: 'tt_video_info_get', params: { auth_code: '#a+b=' }, fetchImpl: f })
    expect(f.mock.calls[1][0]).toContain('%2Bb')
  })

  it('POST: parameter utuh di badan JSON', async () => {
    const f = vi.fn(async () => reply({ code: 0, data: {} }))
    const params = { advertiser_id: '1', auth_code: '#a+b=' }
    await requestOfficial({ token: 't', toolName: 'tt_video_authorize_apply', params, fetchImpl: f })
    const [url, init] = f.mock.calls[0]
    expect(url).toMatch(/\/tt_video\/authorize\/$/)
    expect(JSON.parse(init.body)).toEqual(params)
  })

  it('daftar akun iklan dibentuk seperti MCP, tanpa app secret', async () => {
    const f = vi.fn(async () => reply({ code: 0, data: { list: [{ advertiser_id: '7', name: 'Toko' }] } }))
    const r = await requestOfficial({ token: 't', advertiserIds: ['7'], toolName: 'auth_advertiser_get', fetchImpl: f })
    expect(r.payload.data.list).toEqual([{ advertiser_id: '7', advertiser_name: 'Toko' }])
    expect(f.mock.calls[0][0]).not.toContain('secret')
  })
})

describe('TikTokOfficialApiProvider', () => {
  const mk = (f) => new TikTokOfficialApiProvider({ token: 't', fetchImpl: f, ...fast })

  it('mengulang gangguan sementara lalu berhasil', async () => {
    const f = vi.fn().mockResolvedValueOnce(reply('<html>', 502)).mockResolvedValueOnce(reply({ code: 40100, message: 'x' }))
      .mockResolvedValueOnce(reply({ code: 52404, message: 'Internal error' })).mockResolvedValueOnce(reply({ code: 0, data: { ok: 1 } }))
    expect(await mk(f).callTool('gmv_max_report_get', {})).toEqual({ ok: 1 })
  })
  it('tidak mengulang permintaan salah maupun token ditolak', async () => {
    const bad = vi.fn(async () => reply({ code: 40002, message: 'bad' }))
    await expect(mk(bad).callTool('gmv_max_report_get', {})).rejects.toThrow('40002')
    const auth = vi.fn(async () => reply({ code: 40105, message: 'revoked' }))
    await expect(mk(auth).callTool('gmv_max_report_get', {})).rejects.toMatchObject({ code: 'AUTH_EXPIRED' })
    expect([bad.mock.calls.length, auth.mock.calls.length]).toEqual([1, 1])
  })
  it('menolak semua aksi tulis tanpa menyentuh jaringan', async () => {
    const f = vi.fn()
    for (const [tool, [method]] of Object.entries(OFFICIAL_ENDPOINTS)) {
      if (method === 'POST') await expect(mk(f).callTool(tool, {})).rejects.toThrow('aksi tulis')
    }
    expect(f).not.toHaveBeenCalled()
  })
})

describe('daftar produk toko (scope TikTok Shop tak tersedia)', () => {
  it('lewat MCP sekali dimuat, tak pernah ke API resmi', async () => {
    const f = vi.fn(), callTool = vi.fn(async () => ({ store_products: [] }))
    const loadMcp = vi.fn(async () => ({ callTool }))
    const p = new TikTokOfficialApiProvider({ token: 't', fetchImpl: f, loadMcp })
    await p.callTool('store_product_get', { a: 1 }); await p.callTool('store_product_get', { a: 2 })
    expect([f.mock.calls.length, loadMcp.mock.calls.length, callTool.mock.calls.length]).toEqual([0, 1, 2])
  })
})

describe('loadTiktokProvider', () => {
  const sb = (official, error = null) => ({ from: (t) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => t === 'tiktok_api_connections'
    ? { data: official, error }
    : { data: { access_token: 'mcp', refresh_token: 'r', client_id: 'c', expires_at: new Date(Date.now() + 5 * 3600e3).toISOString() }, error: null } }) }) }) })
  const load = (...a) => loadTiktokProvider({ supabase: sb(...a), workspaceId: 'w' })

  it('memakai API resmi hanya bila sudah diaktifkan', async () => {
    const on = await load({ access_token: 'off', advertiser_ids: ['1'], is_active: true })
    expect(on.provider).toBeInstanceOf(TikTokOfficialApiProvider)
    expect(on.expiresAt).toBeNull()
    expect((await load({ access_token: 'off', is_active: false })).provider).toBeInstanceOf(TikTokMcpProvider)
  })
  it('tetap MCP bila tabel belum ada, tapi galat lain tak ditelan', async () => {
    expect((await load(null, { code: 'PGRST205', message: 'x' })).provider).toBeInstanceOf(TikTokMcpProvider)
    await expect(load(null, { code: '500', message: 'putus' })).rejects.toThrow('putus')
  })
})
