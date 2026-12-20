// Umpan balik global pengganti alert()/confirm() bawaan browser (audit UI
// 2026-12-20): toast kecil bertema + dialog konfirmasi bertema. Dipanggil
// imperatif dari mana saja (handler, catch), dirender oleh <FeedbackHost/> yang
// dipasang sekali di main.jsx.
//
//   toast.success('Tersimpan')            toast.error('Gagal menghapus produk.')
//   if (!(await confirmDialog({ title: 'Hapus produk?', message: '…',
//         confirmLabel: 'Hapus', danger: true }))) return
//   confirmDialog({ …, requireText: ws.name })   // ketik-ulang nama
//
// Bila host belum terpasang (mis. dipanggil sebelum render pertama), jatuh ke
// window.alert/confirm supaya aksi berbahaya tetap butuh konfirmasi.

let state = { toasts: [], confirm: null }
const listeners = new Set()
let seq = 0

function set(next) {
  state = { ...state, ...next }
  listeners.forEach(l => l())
}

export function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const getSnapshot = () => state

export function dismissToast(id) {
  set({ toasts: state.toasts.filter(t => t.id !== id) })
}

/**
 * @param {string} message
 * @param {{ tone?: 'info'|'success'|'error'|'warning', title?: string, duration?: number }} [opts]
 */
export function toast(message, { tone = 'info', title, duration } = {}) {
  if (!listeners.size) { window.alert(title ? `${title}\n\n${message}` : message); return null }
  const id = ++seq
  // Error lebih lama terlihat: biasanya perlu dibaca (pesan + saran).
  const ms = duration ?? (tone === 'error' ? 7000 : 4000)
  set({ toasts: [...state.toasts.slice(-3), { id, message, tone, title }] })
  if (ms > 0) setTimeout(() => dismissToast(id), ms)
  return id
}
toast.success = (m, o) => toast(m, { ...o, tone: 'success' })
toast.error = (m, o) => toast(m, { ...o, tone: 'error' })
toast.warning = (m, o) => toast(m, { ...o, tone: 'warning' })
toast.info = (m, o) => toast(m, { ...o, tone: 'info' })

/**
 * Dialog konfirmasi bertema. Resolve true bila dikonfirmasi.
 * @param {{ title: string, message?: import('react').ReactNode, confirmLabel?: string,
 *   cancelLabel?: string, danger?: boolean, requireText?: string }} opts
 * requireText: pengguna wajib mengetik teks ini (mis. nama workspace) sebelum
 * tombol konfirmasi aktif — untuk aksi yang menghapus banyak data sekaligus.
 */
export function confirmDialog(opts) {
  if (!listeners.size) {
    const txt = [opts.title, typeof opts.message === 'string' ? opts.message : ''].filter(Boolean).join('\n\n')
    if (opts.requireText) return Promise.resolve(window.prompt(`${txt}\n\nKetik "${opts.requireText}" untuk konfirmasi:`) === opts.requireText)
    return Promise.resolve(window.confirm(txt))
  }
  // Dialog sebelumnya (jarang) dianggap dibatalkan.
  state.confirm?.resolve(false)
  return new Promise(resolve => {
    set({ confirm: { ...opts, id: ++seq, resolve } })
  })
}

export function settleConfirm(result) {
  const c = state.confirm
  if (!c) return
  set({ confirm: null })
  c.resolve(result)
}

// Pesan error ramah untuk ditampilkan: hindari pesan teknis mentah (bahasa
// Inggris dari Supabase/fetch) tanpa konteks. `fallback` = kalimat utama.
export function pesanError(fallback, e) {
  const raw = e?.message || ''
  if (!raw) return fallback
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(raw)) {
    return `${fallback} Periksa koneksi internet lalu coba lagi.`
  }
  return `${fallback} (${raw})`
}
