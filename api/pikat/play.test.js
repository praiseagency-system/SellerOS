import { describe, it, expect, vi, beforeEach } from 'vitest'

const TOKEN = 'psl_tokenSambunganTes_abcdefghijklmnop'
const WS = '11111111-2222-3333-4444-555555555555'
const VIDEO = '7703218759078546709'
const PREVIEW = 'https://v16-tt4b.tiktokcdn.com/3f3a559fef5979dba0055fa4077e864b/6b278314/video/x/'

const service = vi.fn()
const resolveConnectionTrusted = vi.fn()
const callBusinessTool = vi.fn()

vi.mock('../_lib/team.js', () => ({ service: (...a) => service(...a) }))
vi.mock('../_lib/tiktokToken.js', () => ({
  resolveConnectionTrusted: (...a) => resolveConnectionTrusted(...a),
  isTokenError: (e) => e?.isTokenError === true,
}))
vi.mock('../gmvmax/tt-video.js', () => ({
  callBusinessTool: (...a) => callBusinessTool(...a),
  sanitizeAuthCode: (c) => String(c || '').trim(),
}))

const { default: handler } = await import('./play.js')
const { keyFromLinkToken, keyIdOf, signPlay } = await import('../_lib/pikatPlay.js')

function signed({ videoId = VIDEO, sparkCode = '#kode+spark', ts = Math.floor(Date.now() / 1000), token = TOKEN, ip = '10.0.0.1' } = {}) {
  const key = keyFromLinkToken(token)
  return {
    method: 'POST',
    headers: {
      'x-pikat-key-id': keyIdOf(key),
      'x-pikat-signature': signPlay(key, { ts, videoId, sparkCode }),
      'x-forwarded-for': ip,
    },
    body: { video_id: videoId, spark_code: sparkCode, ts },
  }
}

function mockRes() {
  const res = { statusCode: 0, body: null, headers: {} }
  res.setHeader = (k, v) => { res.headers[k] = v }
  res.status = (c) => { res.statusCode = c; return res }
  res.json = (b) => { res.body = b; return res }
  return res
}

let ipSeq = 0
const nextIp = () => `10.1.${Math.floor(++ipSeq / 200)}.${ipSeq % 200}`

beforeEach(() => {
  service.mockReset().mockResolvedValue([{ workspace_id: WS, token: TOKEN }])
  resolveConnectionTrusted.mockReset().mockResolvedValue({ access_token: 'tt', advertiser_id: '765' })
  callBusinessTool.mockReset().mockResolvedValue({
    data: { item_info: { item_id: VIDEO }, video_info: { preview_url: PREVIEW, poster_url: 'https://p/poster', duration: 23 } },
  })
})

describe('POST /api/pikat/play', () => {
  it('tanda tangan sah → link MP4 dari tt_video_info_get workspace pemilik sambungan', async () => {
    const res = mockRes()
    await handler(signed({ ip: nextIp() }), res)
    expect(res.statusCode).toBe(200)
    expect(res.body).toMatchObject({ video_url: PREVIEW, poster_url: 'https://p/poster', item_id: VIDEO })
    expect(res.headers['Cache-Control']).toBe('no-store')
    expect(resolveConnectionTrusted).toHaveBeenCalledWith(WS)
    expect(callBusinessTool).toHaveBeenCalledWith('tt', 'tt_video_info_get', { advertiser_id: '765', auth_code: '#kode+spark' })
  })

  it('token sambungan lain → 401 tanpa memanggil TikTok', async () => {
    const res = mockRes()
    await handler(signed({ token: 'psl_bukanTokenYangTersimpan', ip: nextIp() }), res)
    expect(res.statusCode).toBe(401)
    expect(callBusinessTool).not.toHaveBeenCalled()
  })

  it('video_id diubah setelah ditandatangani → 401', async () => {
    const req = signed({ ip: nextIp() })
    req.body.video_id = '7703218759078546710'
    const res = mockRes()
    await handler(req, res)
    expect(res.statusCode).toBe(401)
  })

  it('tanda tangan lama → 401', async () => {
    const res = mockRes()
    await handler(signed({ ts: Math.floor(Date.now() / 1000) - 3600, ip: nextIp() }), res)
    expect(res.statusCode).toBe(401)
  })

  it('kode spark kedaluwarsa → 410', async () => {
    callBusinessTool.mockResolvedValue({ error: 'tiktok_error', code: 40110, error_description: 'expired', http: 502 })
    const res = mockRes()
    await handler(signed({ ip: nextIp() }), res)
    expect(res.statusCode).toBe(410)
    expect(res.body.error).toBe('spark_expired')
  })

  it('kode milik video lain → 409', async () => {
    callBusinessTool.mockResolvedValue({ data: { item_info: { item_id: '999999999999' }, video_info: { preview_url: PREVIEW } } })
    const res = mockRes()
    await handler(signed({ ip: nextIp() }), res)
    expect(res.statusCode).toBe(409)
    expect(res.body.error).toBe('mismatch')
  })

  it('TikTok Ads belum tersambung → 409', async () => {
    resolveConnectionTrusted.mockRejectedValue({ isTokenError: true, http: 404, description: 'belum tersambung' })
    const res = mockRes()
    await handler(signed({ ip: nextIp() }), res)
    expect(res.statusCode).toBe(409)
    expect(res.body.error).toBe('tiktok_not_connected')
  })

  it('selain POST → 405; badan tak lengkap → 400', async () => {
    const r1 = mockRes(); await handler({ method: 'GET', headers: {} }, r1)
    expect(r1.statusCode).toBe(405)
    const r2 = mockRes(); await handler({ method: 'POST', headers: { 'x-forwarded-for': nextIp() }, body: { video_id: 'x' } }, r2)
    expect(r2.statusCode).toBe(400)
  })
})
