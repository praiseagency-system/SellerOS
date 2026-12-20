// Perender toast & dialog konfirmasi global (lihat ./feedback.js). Dipasang
// sekali di main.jsx, di luar App, supaya ikut tersedia di halaman login,
// portal publik, dan semua modul.
import { useId, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react'
import { subscribe, getSnapshot, dismissToast, settleConfirm } from './feedback'
import useDialogA11y from './useDialogA11y'
import Button from './Button'

const EASE_OUT = [0.23, 1, 0.32, 1]

const TONE = {
  success: { icon: CheckCircle2, cls: 'text-success' },
  error: { icon: XCircle, cls: 'text-danger' },
  warning: { icon: AlertTriangle, cls: 'text-warning' },
  info: { icon: Info, cls: 'text-accent' },
}

function ConfirmPanel({ c }) {
  const ref = useRef(null)
  const [typed, setTyped] = useState('')
  const titleId = useId()
  const descId = useId()
  const inputId = useId()
  useDialogA11y(ref, () => settleConfirm(false))
  const needText = !!c.requireText
  const okEnabled = !needText || typed.trim() === c.requireText.trim()

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
      <motion.div
        className="absolute inset-0 bg-black/60"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        onClick={() => settleConfirm(false)}
      />
      <motion.div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={c.message ? descId : undefined}
        tabIndex={-1}
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.18, ease: EASE_OUT }}
        className="relative w-full max-w-md bg-surface rounded-2xl border border-line/10 shadow-pop p-5 outline-none"
      >
        <h2 id={titleId} className="text-base font-bold text-ink-strong pr-6">{c.title}</h2>
        {c.message && <div id={descId} className="text-sm text-ink-muted mt-2 leading-relaxed">{c.message}</div>}
        {needText && (
          <div className="mt-4">
            <label htmlFor={inputId} className="block text-xs text-ink-muted mb-1.5">
              Ketik <span className="font-semibold text-ink-strong">{c.requireText}</span> untuk konfirmasi
            </label>
            <input
              id={inputId}
              data-autofocus=""
              value={typed}
              onChange={e => setTyped(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && okEnabled) settleConfirm(true) }}
              autoComplete="off"
              spellCheck={false}
              className="w-full bg-surface2 border border-line/12 rounded-lg px-3 py-2 text-base sm:text-sm text-ink outline-none focus:border-accent/60"
            />
          </div>
        )}
        <div className="flex justify-end gap-2 mt-5">
          <Button variant="secondary" onClick={() => settleConfirm(false)} data-autofocus={needText ? undefined : ''}>
            {c.cancelLabel || 'Batal'}
          </Button>
          <Button
            variant={c.danger ? 'danger' : 'primary'}
            disabled={!okEnabled}
            onClick={() => settleConfirm(true)}
          >
            {c.confirmLabel || 'Lanjutkan'}
          </Button>
        </div>
      </motion.div>
    </div>
  )
}

export default function FeedbackHost() {
  const { toasts, confirm } = useSyncExternalStore(subscribe, getSnapshot)
  return createPortal(
    <>
      {/* Wilayah live selalu ada di DOM — pembaca layar hanya mengumumkan
          perubahan pada wilayah yang sudah terdaftar sebelumnya. */}
      <div
        aria-live="polite"
        className="fixed z-[310] bottom-24 sm:bottom-6 left-1/2 -translate-x-1/2 w-[min(28rem,calc(100vw-2rem))] flex flex-col gap-2 pointer-events-none"
      >
        <AnimatePresence initial={false}>
          {toasts.map(t => {
            const tone = TONE[t.tone] || TONE.info
            const Icon = tone.icon
            return (
              <motion.div
                key={t.id}
                layout
                role={t.tone === 'error' ? 'alert' : 'status'}
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, transition: { duration: 0.12 } }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                className="pointer-events-auto flex items-start gap-3 bg-surface border border-line/12 rounded-xl shadow-pop px-4 py-3"
              >
                <Icon className={`w-4 h-4 mt-0.5 flex-shrink-0 ${tone.cls}`} aria-hidden="true" />
                <div className="min-w-0 flex-1 text-sm">
                  {t.title && <p className="font-semibold text-ink-strong">{t.title}</p>}
                  <p className="text-ink whitespace-pre-line break-words">{t.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  aria-label="Tutup notifikasi"
                  className="-mr-1 w-7 h-7 flex items-center justify-center rounded-lg text-ink-faint hover:text-ink hover:bg-fill/5 transition-colors flex-shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {confirm && <ConfirmPanel key={confirm.id} c={confirm} />}
      </AnimatePresence>
    </>,
    document.body,
  )
}
