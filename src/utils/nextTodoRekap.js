// Rekap kerja to-do per PIC (murni). Meniru src/lib/todo-rekap.ts Pikat.
//
// "Terlewat" = tugas di daftar "Tugas hari ini" seseorang yang sampai hari itu
// habis tidak diselesaikan, ditunda, atau dinaikkan SIAPA PUN. Hari ini belum
// dihitung (masih bisa dikerjakan). Daftar baru terbentuk saat orangnya membuka
// aplikasi, jadi yang tidak membuka aplikasi terlihat dari `hari`, bukan dari
// angka terlewat.
import { hariWib, perluDicek } from './nextTodoCheck'

export const KATEGORI_REKAP = ['iklan', 'campaign', 'produk']
const kategoriOf = (tab) => (KATEGORI_REKAP.includes(tab) ? tab : 'lain')

/**
 * logs  : baris todo_log { todo_key, user_id, user_name, action, detail, tab, created_at, check_result }
 * daftar: baris todo_daily { user_id, day, tasks: [{ key, tab }] }
 * nama  : Map user_id → nama tampilan (opsional, menang atas user_name di log)
 * hariIni: YYYY-MM-DD (WIB)
 */
export function rekapPic(logs = [], daftar = [], nama = new Map(), hariIni = '') {
  const by = new Map()
  const of = (userId, n = '') => {
    let r = by.get(userId)
    if (!r) {
      r = {
        userId, nama: nama.get(userId) || n || 'Tanpa nama', hari: 0,
        selesai: 0, tunda: 0, naik: 0, terlewat: 0, kategori: {}, hasil: {},
        cek: { membaik: 0, belum: 0, menunggu: 0, takTerukur: 0 },
      }
      by.set(userId, r)
    } else if (n && r.nama === 'Tanpa nama') r.nama = nama.get(userId) || n
    return r
  }
  const sel = (r, tab) => (r.kategori[kategoriOf(tab)] ??= { selesai: 0, tunda: 0, naik: 0, terlewat: 0 })

  const ditangani = new Set()
  for (const l of logs) {
    ditangani.add(`${hariWib(l.created_at)}|${l.todo_key}`)
    const r = of(l.user_id, l.user_name)
    const k = sel(r, l.tab)
    if (l.action === 'tunda') { r.tunda++; k.tunda++; continue }
    if (l.action === 'naik') { r.naik++; k.naik++; continue }
    r.selesai++; k.selesai++
    r.hasil[l.detail] = (r.hasil[l.detail] || 0) + 1
    if (l.check_result === 'membaik') r.cek.membaik++
    else if (l.check_result === 'belum') r.cek.belum++
    else if (l.check_result === 'tak_terukur') r.cek.takTerukur++
    else if (perluDicek(l.todo_key, l.detail)) r.cek.menunggu++
  }
  for (const d of daftar) {
    const r = of(d.user_id)
    r.hari++
    if (d.day >= hariIni) continue
    for (const t of d.tasks || []) {
      if (ditangani.has(`${d.day}|${t.key}`)) continue
      r.terlewat++
      sel(r, t.tab).terlewat++
    }
  }
  return [...by.values()].sort((a, b) => b.selesai - a.selesai || a.nama.localeCompare(b.nama))
}

/** Rincian terbaru dulu (maks. `maks` baris). */
export function riwayatRekap(logs = [], maks = 200) {
  return [...logs]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, maks)
}
