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

// Baris kotak masuk yang ditolak/gagal karena kodenya sudah kedaluwarsa.
export const kodeKedaluwarsa = (row) =>
  ['INVALID', 'FAILED'].includes(row?.status) && (!!row?.preview?.expired || pesanKedaluwarsa(row?.preview?.error))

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
  return { status: 'READY', preview }
}

// Ikat/lepas yang dieksekusi SellerOS sesudah `sinceIso` → video → 'BIND'|'UNBIND'
// (yang terakhir menang). Semua jalur ikat (kotak Pikat via 🔔, "Tambah kode",
// Spark Binding) mencatat approval SPARK_BIND/SPARK_UNBIND berstatus EXECUTED.
export function petaIkatan(approvals) {
  const out = new Map()
  const urut = [...(approvals || [])].sort((a, b) => String(a.executed_at).localeCompare(String(b.executed_at)))
  for (const a of urut) {
    const v = a?.target?.video_id || a?.execution_result?.read_back?.item_id
    if (!v || !/^\d{8,25}$/.test(String(v))) continue
    if (a.action_type === 'SPARK_BIND') out.set(String(v), 'BIND')
    else if (a.action_type === 'SPARK_UNBIND') out.set(String(v), 'UNBIND')
  }
  return out
}

// Potret otorisasi + ikat/lepas sesudahnya → himpunan video_id yang terikat sekarang.
// Hanya AUTHORIZED: EXPIRED (habis) dan CANCEL (dibatalkan) bukan ikatan aktif —
// sama dengan statusForPikat, supaya kotak dan Spark Center tak saling bertentangan.
export function terikatSekarang(authRows, ikatan) {
  const out = new Set((authRows || []).filter(r => r.ad_auth_status === 'AUTHORIZED').map(r => String(r.item_id)))
  for (const [video, aksi] of ikatan || []) aksi === 'BIND' ? out.add(video) : out.delete(video)
  return out
}

// Baris yang sudah diperiksa tapi videonya kini terikat (lewat Ads Manager, tempel
// manual, atau kode lain) → harus pindah ke ALREADY. Dulu hanya baris NEW yang
// dicocokkan, jadi kode "siap diajukan" tertinggal selamanya (23 Des 2026: 40 video).
// Pengajuan yang masih menunggu di 🔔 dibiarkan: keputusannya yang menentukan status.
export const STATUS_DISAMAKAN = ['READY', 'INVALID', 'MISMATCH', 'FAILED']
export const perluJadiTerikat = (rows, bound) => (rows || []).filter(r =>
  STATUS_DISAMAKAN.includes(r.status) && !(r.status === 'READY' && r.approval_id) && !!bound?.has(String(r.video_id)))
// Saringan PostgREST yang sama, supaya baris yang berubah di antaranya tak tertimpa.
export const SARING_BUKAN_ANTREAN = 'approval_id.is.null,status.neq.READY'

// ── Kebalikannya: tertulis terikat, padahal ikatannya sudah hilang (24 Des 2026) ──
// Terjadi saat izin habis/dibatalkan, atau toko pindah akun ads (23 kode Asterixsty
// tertinggal sebagai "Sudah terikat" dari akun lama). Kodenya diperiksa ulang ke
// TikTok; vonisnya yang menentukan status baru.
export const STATUS_TERIKAT = ['BOUND', 'ALREADY']
// Hanya dari potret yang segar: potret lama tak membuktikan ikatan hilang.
export const POTRET_SEGAR_MS = 36 * 3600000
export const potretSegar = (capturedAt, nowMs = Date.now()) => {
  const t = Date.parse(String(capturedAt || ''))
  return Number.isFinite(t) && nowMs - t <= POTRET_SEGAR_MS
}
export const ikatanHilang = (rows, bound) =>
  (rows || []).filter(r => STATUS_TERIKAT.includes(r.status) && !bound?.has(String(r.video_id)))

// Vonis periksa ulang → perubahan baris, atau null = biarkan & coba lagi besok.
// Penolakan yang bukan soal kedaluwarsa bisa karena izin/batas laju, jadi tak cukup
// untuk mencabut status terikat. approval_id lama (EXECUTED) WAJIB dilepas: baris
// READY ber-approval dianggap antre di 🔔 dan dikembalikan ke BOUND.
export function patchIkatanHilang(row, verdict) {
  if (verdict?.status === 'INVALID' && !verdict.preview?.expired) return null
  if (!['READY', 'INVALID', 'MISMATCH'].includes(verdict?.status)) return null
  const preview = { ...(row.preview || {}), ...verdict.preview }
  delete preview.note
  return { status: verdict.status, preview, approval_id: null }
}
