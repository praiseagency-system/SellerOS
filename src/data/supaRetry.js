// Baca Supabase dengan ulang otomatis untuk galat SESAAT.
//
// 24 Des 2026: membuka Performa Video (1–22 Des) menembakkan 63 permintaan;
// satu kena batas waktu database (57014, HTTP 500) dan SELURUH halaman tampil
// nol. Permintaan yang sama normalnya selesai <100 ms, jadi cukup diulang.
import { withRetry } from '../utils/netRetry'

// status 0 = fetch gagal sebelum sampai server.
const sesaat = (error, status) => error.code === '57014' || status === 0 || status === 429 || status >= 500

// `bangun` membuat query BARU tiap percobaan (builder supabase sekali pakai).
export async function bacaUlang(bangun, opts = {}) {
  return withRetry(async () => {
    const { data, error, status } = await bangun()
    if (error) throw Object.assign(new Error(error.message || 'Gagal membaca data.'), { code: error.code, retryable: sesaat(error, status) })
    return data
  }, { tries: 3, baseMs: 700, ...opts })
}
