// Perilaku dialog yang benar untuk overlay buatan sendiri (audit UI 2026-12-20):
//   - fokus pindah ke dalam dialog saat dibuka ([data-autofocus] → wadah),
//   - Tab / Shift+Tab berputar di dalam dialog (focus trap),
//   - Escape menutup (hanya dialog paling dalam — event tidak diteruskan),
//   - fokus kembali ke elemen pemicu saat ditutup.
// Pasang `ref` di wadah dialog dan beri wadah itu tabIndex={-1}.
import { useEffect, useRef } from 'react'

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

export default function useDialogA11y(ref, onClose, { enabled = true } = {}) {
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })

  useEffect(() => {
    if (!enabled) return
    const el = ref.current
    if (!el) return
    const before = document.activeElement
    const auto = el.querySelector('[data-autofocus]')
    ;(auto || el).focus?.({ preventScroll: true })

    function onKey(e) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCloseRef.current?.()
        return
      }
      if (e.key !== 'Tab') return
      const items = [...el.querySelectorAll(FOCUSABLE)].filter(n => n.offsetParent !== null || n === document.activeElement)
      if (!items.length) { e.preventDefault(); return }
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) {
        e.preventDefault(); last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus()
      }
    }
    el.addEventListener('keydown', onKey)
    return () => {
      el.removeEventListener('keydown', onKey)
      if (before && typeof before.focus === 'function' && document.contains(before)) before.focus({ preventScroll: true })
    }
  }, [ref, enabled])
}
