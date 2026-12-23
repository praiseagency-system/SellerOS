// Cari file MP4 sebuah video GMV Max (24 Des 2026).
//
// Player embed TikTok menolak video ber-keranjang kuning, jadi filenya diminta
// dari API. Tiga jalan, menurut urutan pilihan:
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

// Medan poster di endpoint ini bernama lain dari tt_video_info_get.
const fromItem = (item, videoId) => (item?.video_info?.preview_url
  ? playFromInfo({ item_id: videoId, video_info: { ...item.video_info, poster_url: item.video_info.video_cover_url } }, videoId)
  : null)
const fromList = (data, videoId) => fromItem((data?.item_list || []).find(x => String(x.item_id) === videoId), videoId)

const PAGE_SIZE = 50
const MAX_PAGES = 20 // 1.000 video; Des 2026 toko terbesar 253

// Semua video yang dibuka TikTok untuk toko ini, sampul + MP4 → { videos } | galat.
// Halaman lanjutan yang gagal dilewati: katalog sebagian lebih berguna daripada
// tidak ada, dan player masih mencari sendiri video yang tak ada di sini.
export async function loadCatalog({ call, advertiserId, storeId }) {
  if (!storeId) return { videos: [] }
  const ctx = await storeContext(call, advertiserId, storeId)
  if (ctx.error) return ctx
  const page = (n) => call('gmv_max_video_get', { ...ctx.base, page: n, page_size: PAGE_SIZE })
  const first = await page(1)
  if (first.error) return first
  const total = Math.min(Number(first.data?.page_info?.total_page) || 1, MAX_PAGES)
  const hasil = [first]
  for (let n = 2; n <= total; n += 5) {
    hasil.push(...await Promise.all(Array.from({ length: Math.min(5, total - n + 1) }, (_, i) => page(n + i))))
  }
  const videos = []
  for (const r of hasil) for (const item of r.data?.item_list || []) {
    const p = fromItem(item, String(item.item_id))
    if (p?.ok) videos.push({ item_id: String(item.item_id), video_url: p.video_url, poster_url: p.poster_url })
  }
  return { videos }
}

// `call(tool, params)` = callBusinessTool yang sudah terikat token.
// `getSparkCode()` = kode tersimpan untuk video ini, atau null.
// Ketiga jalan ditanyakan SEKALIGUS (semuanya hanya baca) supaya yang ditunggu
// satu putaran, bukan tiga; hasilnya tetap dipilih menurut urutan di atas.
// Balik { play } | { play: null } (TikTok tak membukanya) | { error, http, … }.
export async function findPlay({ call, advertiserId, storeId, videoId, productId, getSparkCode }) {
  const lewatSpark = async () => {
    const kode = await getSparkCode()
    if (!kode) return {}
    const r = await call('tt_video_info_get', { advertiser_id: advertiserId, auth_code: kode })
    if (r.error === 'auth') return r
    // Kode yang ditolak (kedaluwarsa) bukan galat sistem.
    return { play: r.error ? null : playFromInfo(r.data, videoId) }
  }
  const lewatDaftar = async (extra) => {
    const ctx = await konteks
    if (!ctx.base) return ctx
    const r = await call('gmv_max_video_get', { ...ctx.base, keyword: videoId, page_size: 10, ...extra })
    return r.error ? r : { play: fromList(r.data, videoId) }
  }
  const konteks = storeId ? storeContext(call, advertiserId, storeId) : Promise.resolve({})
  const jalan = await Promise.all([
    lewatDaftar({}),
    lewatSpark(),
    productId ? lewatDaftar({ custom_posts_eligible: true, spu_id_list: [productId] }) : {},
  ])
  const ketemu = jalan.find(r => r.play?.ok)
  if (ketemu) return { play: ketemu.play }
  // Galat API tak boleh menyamar jadi "belum diizinkan kreator".
  return jalan.find(r => r.error === 'auth') || jalan.find(r => r.error) || { play: null }
}
