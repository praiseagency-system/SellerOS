// Cek 7 hari — apakah to-do yang ditandai Selesai benar membaik (murni).
// Meniru src/lib/todo-check.ts Pikat, disesuaikan ke sumber data SellerOS.
//
// Dua jenis cek:
//   kondisi  masalah di benda yang SAMA (entityOf) tak lagi muncul di data baru
//            — video boros berhenti, campaign terdaftar, harga tak lagi rugi…
//   naik     angka 7 hari sesudah ≥ 10% di atas 7 hari sebelum (omzet video
//            kandidat boost)
// Jenis lain tidak dicek (kuncinya sudah berganti sendiri, atau tak ada data
// pembanding): keputusan client, kode Pikat, otorisasi borongan.
//
// Tidak adanya bukti hanya boleh dibaca "belum" bila DATANYA LENGKAP — sudah
// mencakup sampai hari ke-7 sesudah ditangani. Data yang belum masuk = tetap
// MENUNGGU (null), sampai BATAS_HARI lalu dianggap tak terukur.
// Semua hari di sini hari WIB.
const DAY = 86400000
const WIB = 7 * 3600000

export const CEK_HARI = 7
export const BATAS_HARI = 21
const NAIK_MIN = 1.1

// Kunci memakai jenis dari KUNCI to-do (bagian ke-2), bukan `kind` tampilan.
const JENIS = {
  'iklan:boros': 'kondisi', 'iklan:izin': 'kondisi', 'iklan:idle': 'kondisi', 'iklan:stale': 'kondisi', 'iklan:renew': 'kondisi',
  'iklan:boost': 'naik',
  'campaign:daftar': 'kondisi', 'campaign:rugi': 'kondisi',
  'produk:q3': 'kondisi', 'produk:turun': 'kondisi', 'produk:rugi': 'kondisi', 'produk:tipis': 'kondisi', 'produk:batal': 'kondisi',
}
// "Tidak perlu tindakan" sudah final — tak ada yang perlu dibuktikan.
const HASIL_DICEK = new Set(['dikerjakan', 'diteruskan'])

const jenisKey = (todoKey) => String(todoKey).split(':').slice(0, 2).join(':')
export const cekJenis = (todoKey) => JENIS[jenisKey(todoKey)] ?? null
export const perluDicek = (todoKey, outcome) => cekJenis(todoKey) !== null && HASIL_DICEK.has(outcome)
/** Log Selesai yang memang perlu dicek — "Tidak perlu tindakan" sudah final. */
export const logPerluDicek = (logs = []) => logs.filter(l => perluDicek(l.todo_key, l.detail))

/** Hari WIB (YYYY-MM-DD) dari waktu apa pun. */
export const hariWib = (t) => new Date(new Date(t).getTime() + WIB).toISOString().slice(0, 10)
const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY)

/**
 * x.todoKey   kunci to-do yang diselesaikan
 * x.selesai   waktu Selesai (ISO)
 * x.now       sekarang (ms / ISO)
 * x.dataSampai hari terakhir (YYYY-MM-DD, WIB) yang sudah ada di sumber datanya
 * x.masih     (kondisi) masalah yang sama masih ada di data terbaru?
 * x.before / x.after  (naik) nilai 7 hari sebelum / sesudah; null = datanya kurang
 * Hasil: { hasil: 'membaik'|'belum'|'tak_terukur', before?, after? } | null (= menunggu)
 */
export function nilaiCek(x) {
  const jenis = cekJenis(x.todoKey)
  if (!jenis) return null
  const d0 = hariWib(x.selesai)
  const lewat = daysBetween(d0, hariWib(x.now))
  // Hari D tidak dihitung: sebagian sebelum, sebagian sesudah ditangani.
  if (lewat <= CEK_HARI) return null
  const buntu = lewat > BATAS_HARI ? { hasil: 'tak_terukur' } : null
  const lengkap = !!x.dataSampai && x.dataSampai >= addDays(d0, CEK_HARI)
  if (!lengkap) return buntu
  if (jenis === 'kondisi') return { hasil: x.masih ? 'belum' : 'membaik' }
  if (x.before == null || x.after == null) return buntu
  // Setengah rupiah: 100 × 1,1 di pecahan biner sedikit di atas 110.
  return { hasil: x.after > 0 && x.after + 0.5 >= x.before * NAIK_MIN ? 'membaik' : 'belum', before: x.before, after: x.after }
}

/** Jendela 7 hari sebelum & sesudah hari Selesai (inklusif), untuk cek `naik`. */
export function jendelaCek(selesai) {
  const d0 = hariWib(selesai)
  return { before: [addDays(d0, -CEK_HARI), addDays(d0, -1)], after: [addDays(d0, 1), addDays(d0, CEK_HARI)] }
}

const ISI = {
  'iklan:boros': 'video masih boros', 'iklan:izin': 'kode spark belum didapat', 'iklan:idle': 'budget masih terpasang',
  'iklan:stale': 'data masih tertinggal', 'iklan:boost': 'omzet belum naik', 'iklan:renew': 'otorisasi belum diperpanjang',
  'campaign:daftar': 'campaign belum didaftarkan', 'campaign:rugi': 'harga masih rugi',
  'produk:q3': 'masih HT·LC', 'produk:turun': 'masih turun', 'produk:rugi': 'varian masih rugi',
  'produk:tipis': 'margin masih tipis', 'produk:batal': 'pembatalan masih tinggi',
}
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

/** "Cek 7 hari: video masih boros sejak ditangani Rina (2 Des)" */
export function catatanCek(todoKey, oleh, selesai) {
  const [, m, d] = hariWib(selesai).split('-').map(Number)
  return `Cek 7 hari: ${ISI[jenisKey(todoKey)] || 'belum membaik'} sejak ditangani${oleh ? ` ${oleh}` : ''} (${d} ${MO[m - 1]})`
}

export const _internal = { addDays, daysBetween }
