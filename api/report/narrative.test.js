// Endpoint narasi AI report: gerbang (sesi, viewer, draft) + jalur sukses.
// SDK Anthropic & fetch (Supabase) di-mock — tak ada panggilan jaringan.
import { describe, it, expect, beforeEach, vi } from 'vitest'

const modelText = { value: '{"summary":"Ringkas.","insights":"• a","plan":"• b"}' }
vi.mock('@anthropic-ai/sdk', () => {
  class APIError extends Error {}
  class Anthropic {
    constructor() { this.messages = { stream: () => ({ finalMessage: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: modelText.value }] }) }) } }
  }
  Anthropic.APIError = APIError
  return { default: Anthropic }
})
const { default: handler } = await import('./narrative.js')

const WS = '11111111-1111-1111-1111-111111111111'
const RID = '22222222-2222-2222-2222-222222222222'
function mockRes() {
  const res = { statusCode: null, body: null }
  res.status = (c) => { res.statusCode = c; return res }
  res.json = (b) => { res.body = b; return res }
  return res
}
const req = (body = { workspace_id: WS, report_id: RID }) => ({ method: 'POST', headers: { authorization: 'Bearer jwt' }, body })

// fetch palsu: /auth/v1/user, tabel reports, rpc can_ws_write.
function stubSupabase({ report = { status: 'draft', snapshot: { version: 1, type: 'ads_gmvmax', period: { label: 'x' }, kpis: [] } }, canWrite = true } = {}) {
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const u = String(url)
    const json = (v) => ({ ok: true, status: 200, json: async () => v, text: async () => JSON.stringify(v) })
    if (u.includes('/auth/v1/user')) return json({ id: `user-${Math.random()}` })
    if (u.includes('/rest/v1/reports')) return json(report ? [report] : [])
    if (u.includes('/rpc/can_ws_write')) return json(canWrite)
    return { ok: false, status: 404, text: async () => 'tidak dikenal', json: async () => ({}) }
  }))
}

describe('api/report/narrative', () => {
  beforeEach(() => {
    process.env.SUPABASE_URL = 'https://x.supabase.co'
    process.env.SUPABASE_ANON_KEY = 'anon'
    process.env.ANTHROPIC_API_KEY = 'tes'
    modelText.value = '{"summary":"Ringkas.","insights":"• a","plan":"• b"}'
  })

  it('draft + penulis → teks dari model', async () => {
    stubSupabase()
    const res = mockRes()
    await handler(req(), res)
    expect(res.statusCode).toBe(200)
    expect(res.body.texts).toEqual({ summary: 'Ringkas.', insights: '• a', plan: '• b' })
  })
  it('tanpa sesi → 401', async () => {
    stubSupabase()
    const res = mockRes()
    await handler({ method: 'POST', headers: {}, body: {} }, res)
    expect(res.statusCode).toBe(401)
  })
  it('viewer → 403', async () => {
    stubSupabase({ canWrite: false })
    const res = mockRes()
    await handler(req(), res)
    expect(res.statusCode).toBe(403)
  })
  it('report bukan milik workspace pemanggil (RLS 0 baris) → 404', async () => {
    stubSupabase({ report: null })
    const res = mockRes()
    await handler(req(), res)
    expect(res.statusCode).toBe(404)
  })
  it('report final → 409', async () => {
    stubSupabase({ report: { status: 'final', snapshot: {} } })
    const res = mockRes()
    await handler(req(), res)
    expect(res.statusCode).toBe(409)
  })
  it('id ngawur → 400', async () => {
    stubSupabase()
    const res = mockRes()
    await handler(req({ workspace_id: 'x', report_id: RID }), res)
    expect(res.statusCode).toBe(400)
  })
  it('jawaban model tak terbaca → 502', async () => {
    stubSupabase()
    modelText.value = 'maaf'
    const res = mockRes()
    await handler(req(), res)
    expect(res.statusCode).toBe(502)
  })
  it('AI belum dikonfigurasi → 503', async () => {
    stubSupabase()
    delete process.env.ANTHROPIC_API_KEY
    delete process.env.ANTHROPIC_AUTH_TOKEN
    const res = mockRes()
    await handler(req(), res)
    expect(res.statusCode).toBe(503)
  })
})
