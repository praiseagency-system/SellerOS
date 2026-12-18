// Aturan pratinjau kode spark (murni) — dipakai browser (data/pikatSpark.js)
// DAN pemeriksa harian di server (scripts/pikat-spark-check.mjs), supaya
// keputusan "cocok / kode salah / milik video lain / sudah terikat" sama persis
// di mana pun kode diperiksa.
export const pickItemId = (info) => info?.item_id || info?.item_info?.item_id || info?.video_info?.item_id || null
export const pickTitle = (info) => info?.text || info?.item_info?.text || info?.video_info?.title || info?.title || ''
export const pickAuthor = (info) => info?.user_name || info?.item_info?.user_name || info?.author_name || ''

// ── Kode kedaluwarsa (18 Des 2026) ──────────────────────────────────────────
// Kode yang izinnya SUDAH habis saat pertama diperiksa dulu jatuh ke INVALID
// ("Kode tidak valid") dan Pikat menagih ulang kreatornya. Kolom status kotak
// masuk tak mengenal EXPIRED (check constraint 0064), jadi tandanya disimpan di
// preview.expired; statusForPikat melaporkannya sebagai EXPIRED → kotak
// Kedaluwarsa di Spark Center Pikat.
export const pesanKedaluwarsa = (s) => /expir|k[ae]daluw?arsa/i.test(String(s || ''))
const pickAuth = (info) => info?.auth_info || info?.item_info?.auth_info || null
const tglTikTok = (v) => Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? String(v).replace(' ', 'T') : `${String(v).replace(' ', 'T')}Z`)

// Info pratinjau menyebut izinnya sudah habis? → tanggal habisnya (atau true).
export function izinHabis(info, nowMs = Date.now()) {
  const auth = pickAuth(info)
  if (!auth) return null
  const end = auth.auth_end_time || null
  if (String(auth.ad_auth_status || '').toUpperCase() === 'EXPIRED') return end || true
  if (end && tglTikTok(end) <= nowMs) return end
  return null
}

// READY yang tanggal habis izinnya (dicatat saat pratinjau) sudah lewat: kode
// itu tak bisa diikat lagi walau dulu cocok.
export const izinSiapLewat = (row, nowMs = Date.now()) => {
  const end = row?.preview?.auth_end_time
  return row?.status === 'READY' && !!end && tglTikTok(end) <= nowMs
}

// Baris kotak masuk yang kodenya sudah kedaluwarsa: ditolak/gagal karena itu,
// atau READY yang izinnya habis sebelum sempat diikat.
export const kodeKedaluwarsa = (row, nowMs = Date.now()) =>
  (['INVALID', 'FAILED'].includes(row?.status) && (!!row?.preview?.expired || pesanKedaluwarsa(row?.preview?.error)))
  || izinSiapLewat(row, nowMs)

// ── Periksa ulang READY lama (19 Des 2026) ──────────────────────────────────
// Kode yang dinilai READY sebelum aturan kedaluwarsa ada tak pernah diperiksa
// lagi (pemeriksa harian hanya mengambil NEW), jadi kode yang sudah habis tetap
// "Menunggu diikat" di Pikat. Penandanya: preview READY baru SELALU berisi kunci
// auth_end_time (null bila TikTok tak menyebutnya); READY tanpa kunci itu = belum
// dinilai dengan aturan ini.
export const perluCekUlang = (row) =>
  row?.status === 'READY' && !row?.approval_id && !(row?.preview && 'auth_end_time' in row.preview)

// Hasil periksa ulang hanya boleh memindahkan kode ke Kedaluwarsa atau
// memperbarui pratinjau READY-nya. Penolakan lain (kode dicabut, salah, milik
// video lain) tidak dicap di sini, supaya kreator tak ditagih ulang tanpa
// diperiksa tim; baris diberi tanda supaya tak diperiksa tiap hari.
export function vonisCekUlang(row, verdict) {
  if (verdict.status === 'READY' || kodeKedaluwarsa(verdict)) return verdict
  return { status: 'READY', preview: { ...(row.preview || {}), auth_end_time: null } }
}

// Keputusan pratinjau — supaya aturannya teruji tanpa TikTok.
export function judgePreview(row, info, error, boundIds, nowMs = Date.now()) {
  if (boundIds?.has(String(row.video_id))) return { status: 'ALREADY', preview: { note: 'sudah terikat ke ad account' } }
  if (error) {
    const pesan = String(error).slice(0, 200)
    return { status: 'INVALID', preview: pesanKedaluwarsa(pesan) ? { error: pesan, expired: true } : { error: pesan } }
  }
  const itemId = pickItemId(info)
  const preview = { item_id: itemId, title: pickTitle(info).slice(0, 200), author: pickAuthor(info) }
  // TikTok tak selalu mengembalikan item_id pada info — tanpa itu tak bisa
  // dibuktikan beda, jadi dianggap cocok (sama dengan jalur tempel manual).
  if (itemId && String(itemId) !== String(row.video_id)) return { status: 'MISMATCH', preview }
  // Kode milik video ini tapi izinnya sudah habis: tak bisa diikat.
  const habis = izinHabis(info, nowMs)
  if (habis) {
    return { status: 'INVALID', preview: {
      ...preview, expired: true, error: 'izin spark sudah kedaluwarsa',
      auth_end_time: typeof habis === 'string' ? habis : null,
    } }
  }
  return { status: 'READY', preview: { ...preview, auth_end_time: pickAuth(info)?.auth_end_time || null } }
}
