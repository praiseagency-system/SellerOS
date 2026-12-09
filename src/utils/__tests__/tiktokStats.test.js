import { describe, it, expect } from 'vitest'
import { parseTikTokStats, engagementFromStats } from '../tiktokStats'

// HTML rekaan berbentuk halaman video TikTok.
const page = (scope) => `<html><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ __DEFAULT_SCOPE__: scope })}</script></html>`

describe('parseTikTokStats', () => {
  it('ambil yang terbesar dari stats & statsV2 (string); createTime → postedAt', () => {
    const s = parseTikTokStats(page({ 'webapp.video-detail': { statusCode: 0, itemInfo: { itemStruct: {
      createTime: '1795132246', stats: { playCount: 2839, diggCount: 6, commentCount: 0, shareCount: 1, collectCount: 0 },
      statsV2: { playCount: '2900', diggCount: '6', commentCount: '0', shareCount: '1', collectCount: '2' } } } } }))
    expect(s).toMatchObject({ status: 'ok', views: 2900, likes: 6, shares: 1, saves: 2 })
    expect(s.postedAt).toBe(new Date(1795132246 * 1000).toISOString())
  })
  it('video tak ada → notfound; captcha → blocked; tanpa statistik → blocked', () => {
    expect(parseTikTokStats(page({ 'webapp.video-detail': { statusCode: 10204 } })).status).toBe('notfound')
    expect(parseTikTokStats('<div id="secsdk-captcha-drag">').status).toBe('blocked')
    expect(parseTikTokStats(page({ 'webapp.video-detail': { statusCode: 0, itemInfo: { itemStruct: { stats: {} } } } })).status).toBe('blocked')
  })

  it('video khusus iklan (itemStruct kerangka: tanpa stats/author, createTime 0) → notfound, bukan blocked', () => {
    // Bentuk nyata 9 Des 2026 (video 7669010463388175637).
    const stub = { id: '7669010463388175637', privateItem: false, secret: false, forFriend: false, itemCommentStatus: 0, createTime: '0' }
    expect(parseTikTokStats(page({ 'webapp.video-detail': { statusCode: 0, statusMsg: '', itemInfo: { itemStruct: stub } } })))
      .toEqual({ status: 'notfound', reason: 'hidden' })
  })
  it('halaman tak dikenali → error', () => {
    expect(parseTikTokStats('<html>apa saja</html>').status).toBe('error')
    expect(parseTikTokStats('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">{rusak</script>').status).toBe('error')
  })
  it('engagementFromStats', () => {
    expect(engagementFromStats({ views: 1000, likes: 40, comments: 5, shares: 5 })).toBe(0.05)
    expect(engagementFromStats({ views: 0 })).toBeNull()
    expect(engagementFromStats(null)).toBeNull()
  })
})
