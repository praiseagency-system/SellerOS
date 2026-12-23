import { describe, it, expect, vi } from 'vitest'
import { findPlay } from './gmvmaxPlay.js'

const VID = '7500000000000000001'
const URL_MP4 = 'https://v16.tiktokcdn.com/x.mp4'
let toko = 0

// storeId baru tiap tes: konteks toko di-cache di modul.
function siapkan(jawab = {}, kode = null) {
  const storeId = `S${++toko}`
  const call = vi.fn(async (tool, p) => {
    if (tool === 'gmv_max_store_list_get') return { data: { store_list: [{ store_id: storeId, store_authorized_bc_id: 'BC' }] } }
    if (tool === 'gmv_max_identity_get') return { data: { identity_list: [
      { identity_id: 'I1', identity_type: 'TTS_TT', product_gmv_max_available: true, display_name: 'x' },
      { identity_id: 'I2', identity_type: 'BC_AUTH_TT', product_gmv_max_available: false },
    ] } }
    if (tool === 'tt_video_info_get') return jawab.spark || { error: 'tiktok_error', http: 502 }
    return (p.custom_posts_eligible ? jawab.custom : jawab.utama) || { data: { item_list: [] } }
  })
  const getSparkCode = vi.fn(async () => kode)
  return { call, getSparkCode, args: { call, getSparkCode, advertiserId: 'A', storeId, videoId: VID, productId: 'P' } }
}
const item = (id) => ({ data: { item_list: [{ item_id: id, video_info: { preview_url: URL_MP4, video_cover_url: 'https://c/p.jpg' } }] } })

describe('findPlay', () => {
  it('video berizin: pencocokan persis, hanya identity yang tersedia, kode spark tak disentuh', async () => {
    const s = siapkan({ utama: item(VID) })
    const { play } = await findPlay(s.args)
    expect(play).toMatchObject({ ok: true, video_url: URL_MP4, poster_url: 'https://c/p.jpg', item_id: VID })
    const p = s.call.mock.calls.find(c => c[0] === 'gmv_max_video_get')[1]
    expect(p).toMatchObject({ keyword: VID, need_auth_code_video: true, store_authorized_bc_id: 'BC' })
    expect(p.identity_list).toEqual([{ identity_id: 'I1', identity_type: 'TTS_TT', store_id: s.args.storeId }])
    expect(s.getSparkCode).not.toHaveBeenCalled()
  })
  it('hasil dengan ID lain tidak diputar', async () => {
    const s = siapkan({ utama: item('999') })
    expect(await findPlay(s.args)).toEqual({ play: null })
  })
  it('jatuh ke kode spark tersimpan', async () => {
    const s = siapkan({ spark: { data: { item_info: { item_id: VID }, video_info: { preview_url: URL_MP4 } } } }, '#k')
    expect((await findPlay(s.args)).play.video_url).toBe(URL_MP4)
  })
  it('kode spark kedaluwarsa → lanjut ke customized posts satu produk', async () => {
    const s = siapkan({ custom: item(VID) }, '#k')
    expect((await findPlay(s.args)).play.video_url).toBe(URL_MP4)
    expect(s.call.mock.calls.at(-1)[1]).toMatchObject({ custom_posts_eligible: true, spu_id_list: ['P'] })
  })
  it('galat TikTok dilaporkan, bukan disamarkan jadi "belum diizinkan"', async () => {
    const s = siapkan({ utama: { error: 'tiktok_error', http: 502, code: 50000 } })
    expect(await findPlay({ ...s.args, productId: null })).toMatchObject({ error: 'tiktok_error', code: 50000 })
  })
  it('token ditolak menghentikan pencarian', async () => {
    const s = siapkan({ utama: { error: 'auth', http: 401 } }, '#k')
    expect(await findPlay(s.args)).toMatchObject({ error: 'auth' })
    expect(s.getSparkCode).not.toHaveBeenCalled()
  })
  it('konteks toko dipakai ulang', async () => {
    const s = siapkan({ utama: item(VID) })
    await findPlay(s.args); await findPlay(s.args)
    expect(s.call.mock.calls.filter(c => c[0] === 'gmv_max_store_list_get')).toHaveLength(1)
  })
})
