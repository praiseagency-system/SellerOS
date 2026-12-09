// Tahap alur Boost Center — dipakai BoostPage (strip) dan Next To-do (tombol
// "Buka Boost Center" menitipkan tahap tujuan lewat kunci yang sama).
export const BOOST_STAGE_KEY = 'boost_center_stage_v2'
export const BOOST_STAGES = [
  { id: 'kandidat', label: 'Kandidat', hint: 'video jempolan belum berkode' },
  { id: 'diminta', label: 'Kode diminta', hint: 'menunggu kode dari kreator' },
  { id: 'masuk', label: 'Kode masuk', hint: 'diperiksa otomatis tiap pagi' },
  { id: 'siap', label: 'Siap diajukan', hint: 'lolos pemeriksaan — ajukan', hot: true },
  { id: 'lonceng', label: 'Di lonceng', hint: 'menunggu persetujuan', hot: true },
  { id: 'terikat', label: 'Terikat', hint: 'masuk kolam GMV Max' },
]
/** Titip tahap tujuan sebelum pindah ke Boost Center (gagal simpan = diabaikan). */
export function setBoostStage(id) {
  try { if (BOOST_STAGES.some(s => s.id === id)) localStorage.setItem(BOOST_STAGE_KEY, id) } catch { /* abaikan */ }
}
