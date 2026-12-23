import { useRef } from 'react'
import { X } from 'lucide-react'
import useDialogA11y from './ui/useDialogA11y'

// Modal overlay generik: judul + tombol tutup + body scrollable.
// Dipakai untuk jendela Import di tiap section (Kuadran, Performa Toko).
// Aksesibilitas (audit UI 2026-12-20): Escape menutup, fokus terkunci di dalam
// dialog, fokus kembali ke pemicu saat ditutup, judul dihubungkan aria-labelledby.
export default function Modal({ title, subtitle, onClose, children, maxWidth = 'max-w-2xl' }) {
  const ref = useRef(null)
  useDialogA11y(ref, onClose)
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 bg-black/60 backdrop-blur-sm overflow-auto"
      onClick={onClose}>
      {/* Kepala gaya Pikat (redesign Tahap 4): judul tebal + subjudul abu,
          tombol tutup persegi ber-hover. */}
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="modal-title"
        className={`bg-surface w-full ${maxWidth} rounded-2xl border border-line/10 shadow-pop my-8 flex flex-col max-h-[90vh] outline-none`}
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-line/10 flex-shrink-0">
          <div className="min-w-0">
            <h2 id="modal-title" className="text-base font-bold text-ink-strong truncate">{title}</h2>
            {subtitle && <p className="text-xs text-ink-faint truncate mt-0.5">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-fill/5 transition-colors flex-shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-auto">{children}</div>
      </div>
    </div>
  )
}
