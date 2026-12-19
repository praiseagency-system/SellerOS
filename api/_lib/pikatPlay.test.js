import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import {
  keyFromLinkToken, keyIdOf, signPlay, verifyPlay, findLinkByKeyId,
  expiresAtFromUrl, playFromInfo, mapTikTokError, MAX_SKEW_S,
} from './pikatPlay.js'

const TOKEN = 'psl_contohTokenSambunganUntukTes_1234567890abcdef'
const NOW = 1_797_665_000

describe('kunci putar Pikat', () => {
  it('kunci = sha256(token), sama dengan SellerOsLink.tokenHash di Pikat', () => {
    expect(keyFromLinkToken(TOKEN)).toBe(createHash('sha256').update(TOKEN).digest('hex'))
  })

  it('key id tidak membocorkan kunci', () => {
    const key = keyFromLinkToken(TOKEN)
    const kid = keyIdOf(key)
    expect(kid).toMatch(/^[0-9a-f]{32}$/)
    expect(key.startsWith(kid)).toBe(false)
  })

  it('menemukan sambungan dari key id, mengabaikan baris tanpa token', () => {
    const key = keyFromLinkToken(TOKEN)
    const links = [{ workspace_id: 'a', token: null }, { workspace_id: 'b', token: 'psl_lain' }, { workspace_id: 'c', token: TOKEN }]
    expect(findLinkByKeyId(keyIdOf(key), links)).toEqual({ workspaceId: 'c', key })
    expect(findLinkByKeyId('0'.repeat(32), links)).toBeNull()
    expect(findLinkByKeyId('bukan-hex', links)).toBeNull()
  })
})

// Vektor bersama dengan Pikat (src/lib/selleros-play.test.ts). Kalau salah satu
// sisi mengubah rumus tanda tangan, tes di KEDUA repo harus gagal.
describe('vektor tanda tangan bersama Pikat', () => {
  it('cocok dengan nilai yang dikunci di tes Pikat', () => {
    const key = keyFromLinkToken('psl_vektorUji')
    expect(key).toBe('b182aec69496457607d333ecec022b943cf7d3cc318489c685c662789dddb5be')
    expect(keyIdOf(key)).toBe('0c1506e26090ec4f3379a7c65aac052e')
    expect(signPlay(key, { ts: 1797665000, videoId: '7703218759078546709', sparkCode: '#abc+def' }))
      .toBe('4fc83ffd18964ade559fcac7b459ba025306523f8d615c5a9c4184a2a036e29f')
  })
})

describe('verifyPlay', () => {
  const key = keyFromLinkToken(TOKEN)
  const payload = { ts: NOW, videoId: '7703218759078546709', sparkCode: '#abc+def' }
  const sig = signPlay(key, payload)

  it('menerima tanda tangan yang benar', () => {
    expect(verifyPlay(key, sig, payload, NOW + 10)).toBe(true)
  })

  it('menolak video atau kode yang diganti', () => {
    expect(verifyPlay(key, sig, { ...payload, videoId: '7703218759078546710' }, NOW)).toBe(false)
    expect(verifyPlay(key, sig, { ...payload, sparkCode: '#abc def' }, NOW)).toBe(false)
  })

  it('menolak kunci lain', () => {
    expect(verifyPlay(keyFromLinkToken('psl_lain'), sig, payload, NOW)).toBe(false)
  })

  it('menolak tanda tangan kedaluwarsa atau dari masa depan', () => {
    expect(verifyPlay(key, sig, payload, NOW + MAX_SKEW_S + 1)).toBe(false)
    expect(verifyPlay(key, sig, payload, NOW - MAX_SKEW_S - 1)).toBe(false)
  })

  it('menolak bentuk tanda tangan yang salah tanpa melempar', () => {
    expect(verifyPlay(key, 'xyz', payload, NOW)).toBe(false)
    expect(verifyPlay(key, sig.slice(0, 63), payload, NOW)).toBe(false)
    expect(verifyPlay(key, sig, { ...payload, ts: 'abc' }, NOW)).toBe(false)
  })
})

describe('expiresAtFromUrl', () => {
  it('membaca detik unix hex dari URL CDN TikTok', () => {
    const url = 'https://v16-tt4b.tiktokcdn.com/3f3a559fef5979dba0055fa4077e864b/6b278314/video/tos/alisg/x/?a=1180'
    expect(expiresAtFromUrl(url)).toBe(new Date(0x6b278314 * 1000).toISOString())
  })
  it('null untuk URL lain', () => {
    expect(expiresAtFromUrl('https://example.com/video.mp4')).toBeNull()
    expect(expiresAtFromUrl(null)).toBeNull()
  })
})

describe('playFromInfo', () => {
  const info = {
    item_info: { item_id: '7703218759078546709' },
    video_info: {
      preview_url: 'https://v16-tt4b.tiktokcdn.com/3f3a559fef5979dba0055fa4077e864b/6b278314/video/x/',
      poster_url: 'https://p16.tiktokcdn.com/poster.image', duration: 23.1, width: 1080, height: 1920,
    },
  }

  it('mengembalikan link MP4 dan metadata', () => {
    const p = playFromInfo(info, '7703218759078546709')
    expect(p).toMatchObject({ ok: true, video_url: info.video_info.preview_url, poster_url: info.video_info.poster_url, duration: 23.1, width: 1080, height: 1920 })
    expect(p.expires_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('menolak kode milik video lain', () => {
    expect(playFromInfo(info, '1111111111111111111')).toMatchObject({ ok: false, error: 'mismatch' })
  })

  it('no_video bila TikTok tak mengirim preview_url', () => {
    expect(playFromInfo({ item_info: { item_id: '1' }, video_info: {} }, '1')).toMatchObject({ ok: false, error: 'no_video' })
  })
})

describe('mapTikTokError', () => {
  it('kode spark kedaluwarsa → 410', () => {
    expect(mapTikTokError({ error: 'tiktok_error', code: 40110 })).toMatchObject({ http: 410, error: 'spark_expired' })
  })
  it('token TikTok ditolak → 503', () => {
    expect(mapTikTokError({ error: 'auth' })).toMatchObject({ http: 503, error: 'tiktok_not_connected' })
  })
  it('galat lain → 502 dengan pesan TikTok', () => {
    expect(mapTikTokError({ error: 'tiktok_error', error_description: 'Post code is incorrect' })).toMatchObject({ http: 502, error_description: 'Post code is incorrect' })
  })
})
