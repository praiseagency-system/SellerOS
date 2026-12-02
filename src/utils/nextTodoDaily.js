// "Tugas hari ini" — potongan Next To-do yang didorong ke tiap orang lewat
// popup (murni). Meniru src/lib/daily-tasks.ts Pikat.
//
// Next To-do tetap daftar lengkapnya. Yang didorong hanya MAX_HARIAN per orang
// supaya daftarnya benar-benar habis dikerjakan:
//   • yang sudah naik ke Owner hanya masuk daftar Owner, dan selalu di depan
//   • bukan peluang: paling parah dulu, lalu bergiliran antar-tab supaya
//     campaign tidak selalu kalah dari iklan
//   • peluang maksimal MAX_PELUANG, disisipkan setiap dua tugas lain
// Hanya tugas MENDESAK (kritis / naik ke Owner) yang membuat popup muncul lagi tiap jam.
import { SEVERITY } from './nextTodo'

export const MAX_HARIAN = 10
export const MAX_PELUANG = 3
export const TUGAS_JAM_MULAI = 9
export const TUGAS_JAM_TUTUP = 19
export const ULANG_MS = 3600000

export const isUrgent = (t) => t.severity === 'critical' || !!t.escalated

/** Tanggal & jam WIB. */
export function wibNow(now = Date.now()) {
  const w = new Date(new Date(now).getTime() + 7 * 3600000)
  return { date: w.toISOString().slice(0, 10), hour: w.getUTCHours() }
}
export const jendelaBuka = (now = Date.now()) => {
  const { hour } = wibNow(now)
  return hour >= TUGAS_JAM_MULAI && hour < TUGAS_JAM_TUTUP
}

function roundRobin(todos) {
  const by = new Map()
  for (const t of [...todos].sort((a, b) => (b.stake || 0) - (a.stake || 0))) by.set(t.tab, [...(by.get(t.tab) || []), t])
  const groups = [...by.values()]
  const out = []
  for (let i = 0; out.length < todos.length; i++) for (const g of groups) if (g[i]) out.push(g[i])
  return out
}

/** Pilih & urutkan tugas hari ini dari to-do aktif (sudah lewat applyStates). */
export function pickDaily(todos, { isOwner = false } = {}) {
  const naik = isOwner ? todos.filter(t => t.escalated).sort((a, b) => (b.stake || 0) - (a.stake || 0)) : []
  const biasa = todos.filter(t => !t.escalated)
  const kerja = biasa.filter(t => t.severity !== 'growth')
  const utama = naik.concat(['critical', 'warning'].flatMap(s => roundRobin(kerja.filter(t => t.severity === s))))
  const peluang = biasa.filter(t => t.severity === 'growth')
    .sort((a, b) => (b.stake || 0) - (a.stake || 0)).slice(0, MAX_PELUANG)
  const out = []
  while (out.length < MAX_HARIAN && (utama.length || peluang.length)) {
    const giliranPeluang = out.length % 3 === 2
    out.push(giliranPeluang ? (peluang.shift() ?? utama.shift()) : (utama.shift() ?? peluang.shift()))
  }
  return out
}

/**
 * Isi snapshot yang disimpan (todo_daily.tasks): cukup untuk menampilkan popup
 * di halaman mana pun tanpa menghitung ulang semua sumber.
 */
export const snapshotOf = (t) => ({
  key: t.key, tab: t.tab, kind: t.kind, severity: t.severity, title: t.title, reason: t.reason,
  stake: t.stake || 0, stakeNote: t.stakeNote || '', link: t.link || null, urgent: isUrgent(t),
  videoId: t.videoId || null, account: t.account || null, roas: t.roas ?? null,
})

/**
 * Sisa tugas hari ini: snapshot dikurangi yang sudah selesai/ditunda.
 * states: baris todo_states untuk kunci-kunci snapshot.
 */
export function sisaTugas(snapshot, states = [], now = Date.now()) {
  const m = new Map(states.map(s => [s.todo_key, s]))
  return (snapshot || []).filter(t => {
    const s = m.get(t.key)
    if (!s) return true
    if (s.status === 'resolved') return false
    if (s.status === 'snoozed' && s.snoozed_until && Date.parse(s.snoozed_until) > now) return false
    return true
  })
}

/**
 * Perlu muncul sekarang?
 *   • hanya di jendela 09–19 WIB, dan bila masih ada tugas
 *   • sekali per hari (seenDate), lalu tiap jam HANYA bila masih ada yang mendesak
 */
export function popupDue({ now = Date.now(), tasks = [], seenDate = '', lastShownAt = 0 }) {
  if (!jendelaBuka(now) || tasks.length === 0) return false
  if (seenDate !== wibNow(now).date) return true
  return tasks.some(t => t.urgent) && now - (Number(lastShownAt) || 0) >= ULANG_MS
}

export const sevRank = (t) => SEVERITY[t.severity]?.rank ?? 9
