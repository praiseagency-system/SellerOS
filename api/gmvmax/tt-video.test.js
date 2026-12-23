import { describe, it, expect, vi, afterEach } from 'vitest'
import { callBusinessTool, isTokenRejection } from './tt-video.js'

// fetch palsu: initialize → OK, notifications → OK, tools/call → payload TikTok.
function stubMcp(payload) {
  const json = (o) => ({ status: 200, text: async () => JSON.stringify(o) })
  vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
    const body = JSON.parse(init.body)
    if (body.method === 'initialize') return json({ result: { ok: true } })
    if (body.method === 'notifications/initialized') return json({})
    return json({ result: { content: [{ text: JSON.stringify(payload) }] } })
  }))
}
afterEach(() => vi.unstubAllGlobals())

describe('isTokenRejection', () => {
  it('mengenali galat token akses/refresh', () => {
    expect(isTokenRejection('refresh token expired')).toBe(true)
    expect(isTokenRejection('Access token is expired')).toBe(true)
    expect(isTokenRejection('access_token invalid')).toBe(true)
    expect(isTokenRejection('Invalid access token')).toBe(true)
  })
  it('penolakan kode spark BUKAN galat token', () => {
    expect(isTokenRejection('Post code is incorrect')).toBe(false)
    expect(isTokenRejection('The auth code has expired')).toBe(false)
    expect(isTokenRejection('')).toBe(false)
    expect(isTokenRejection(undefined)).toBe(false)
  })
})

describe('callBusinessTool', () => {
  it('"refresh token expired" (HTTP 200, code≠0) → auth, bukan tiktok_error', async () => {
    // Bentuk nyata 2 Des 2026: dicatat tiktok_error → 946 kode sah dicap INVALID.
    stubMcp({ code: 40105, message: 'refresh token expired' })
    const r = await callBusinessTool('tok', 'tt_video_info_get', { auth_code: '#x' })
    expect(r).toMatchObject({ error: 'auth', http: 401, code: 40105 })
  })
  it('kode spark ditolak tetap tiktok_error', async () => {
    stubMcp({ code: 40002, message: 'Post code is incorrect' })
    const r = await callBusinessTool('tok', 'tt_video_info_get', { auth_code: '#x' })
    expect(r).toMatchObject({ error: 'tiktok_error', http: 502 })
  })
  it('sukses → data', async () => {
    stubMcp({ code: 0, data: { item_info: { item_id: '1' } } })
    expect(await callBusinessTool('tok', 'tt_video_info_get', {})).toEqual({ data: { item_info: { item_id: '1' } } })
  })
})
