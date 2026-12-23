// Cari file MP4 sebuah video GMV Max (24 Des 2026).
//
// Player embed TikTok menolak video ber-keranjang kuning, jadi filenya diminta
// dari API. Tiga jalan, dicoba berurutan sampai satu berhasil:
//   1. gmv_max_video_get + keyword=<video id> (cocok persis) — video akun toko
//      dan video yang kode spark-nya sudah terikat ke akun iklan.
//   2. kode spark tersimpan dari Pikat → tt_video_info_get (tidak mengikat).
//   3. gmv_max_video_get mode customized posts untuk satu produk.
// Diukur 24 Des 2026 (belanja 15–22 Des): jalan 1–3 mencakup ±55% belanja dari
// 60 video teratas, tapi hanya sebagian kecil video affiliate berbelanja kecil.
// Sisanya memang tak dibuka TikTok sampai kreatornya memberi kode spark.
import { playFromInfo } from '../../src/utils/sparkPlay.js'

const TTL_MS = 10 * 60_000
const IDENTITY_KEYS = ['identity_id', 'identity_type', 'identity_authorized_bc_id', 'identity_authorized_shop_id', 'store_id']
const cache = new Map() // `${advertiser}|${store}` → { at, base }

// BC toko + akun TikTok yang boleh dipakai GMV Max; jarang berubah.
async function storeContext(call, advertiserId, storeId) {
  const key = `${advertiserId}|${storeId}`
  const ada = cache.get(key)
  if (ada && Date.now() - ada.at < TTL_MS) return { base: ada.base }
  const sl = await call('gmv_max_store_list_get', { advertiser_id: advertiserId })
  if (sl.error) return sl
  const bcId = (sl.data?.store_list || []).find(s => String(s.store_id) === storeId)?.store_authorized_bc_id
  if (!bcId) return { error: 'store_not_found', error_description: 'Toko ini tak ada di akun iklan yang tersambung.', http: 409 }
  const base = { advertiser_id: advertiserId, store_id: storeId, store_authorized_bc_id: String(bcId) }
  const idn = await call('gmv_max_identity_get', base)
  if (idn.error) return idn
  const identities = (idn.data?.identity_list || []).filter(x => x.product_gmv_max_available).slice(0, 20).map(x => {
    const o = Object.fromEntries(IDENTITY_KEYS.filter(k => x[k]).map(k => [k, String(x[k])]))
    if (o.identity_type === 'TTS_TT' && !o.store_id) o.store_id = storeId
    return o
  })
  const hasil = { ...base, need_auth_code_video: true, ...(identities.length ? { identity_list: identities } : {}) }
  cache.set(key, { at: Date.now(), base: hasil })
  return { base: hasil }
}

const fromList = (data, videoId) => {
  const item = (data?.item_list || []).find(x => String(x.item_id) === videoId)
  if (!item?.video_info?.preview_url) return null
  // Medan poster di endpoint ini bernama lain dari tt_video_info_get.
  return playFromInfo({ item_id: videoId, video_info: { ...item.video_info, poster_url: item.video_info.video_cover_url } }, videoId)
}

// `call(tool, params)` = callBusinessTool yang sudah terikat token.
// `getSparkCode()` = kode tersimpan untuk video ini, atau null.
// Balik { play } | { play: null } (TikTok tak membukanya) | { error, http, … }.
export async function findPlay({ call, advertiserId, storeId, videoId, productId, getSparkCode }) {
  let galat = null
  const ctx = storeId ? await storeContext(call, advertiserId, storeId) : {}
  if (ctx.error === 'auth') return ctx
  if (ctx.error) galat = ctx

  if (ctx.base) {
    const r = await call('gmv_max_video_get', { ...ctx.base, keyword: videoId, page_size: 10 })
    if (r.error === 'auth') return r
    if (r.error) galat = r
    const play = fromList(r.data, videoId)
    if (play?.ok) return { play }
  }

  const kode = await getSparkCode()
  if (kode) {
    const r = await call('tt_video_info_get', { advertiser_id: advertiserId, auth_code: kode })
    if (r.error === 'auth') return r
    // Kode yang ditolak (kedaluwarsa) bukan galat sistem: lanjut ke jalan 3.
    const play = r.error ? null : playFromInfo(r.data, videoId)
    if (play?.ok) return { play }
  }

  if (ctx.base && productId) {
    const r = await call('gmv_max_video_get', {
      ...ctx.base, keyword: videoId, page_size: 10, custom_posts_eligible: true, spu_id_list: [productId],
    })
    if (r.error === 'auth') return r
    if (r.error) galat = r
    const play = fromList(r.data, videoId)
    if (play?.ok) return { play }
  }
  // Galat API tak boleh menyamar jadi "belum diizinkan kreator".
  return galat || { play: null }
}
