import { useRef } from 'react'
import { Trash2, Download, Upload, Clock, FolderOpen } from 'lucide-react'
import { QUADRANT_CONFIG } from '../utils/quadrantUtils'
import { exportSession, parseImportedSession } from '../utils/storage'
import { deleteSession, saveSession } from '../data/periods'
import { PlatformIcon } from './PlatformIcon'
import Modal from './Modal'
import { toast, confirmDialog, pesanError } from './ui/feedback'
import { fmtDesimal, fmtAngka } from '../utils/format'

// Warna platform dari token (Shopee oranye, TikTok cyan) — dulu Shopee biru.
const PLATFORM_STYLE = {
  shopee: { color: 'bg-shopee/10 text-shopee' },
  tiktok: { color: 'bg-tiktok/10 text-tiktok' },
}

function SessionCard({ session, onDelete, onExport, onLoad, isLatest }) {
  const st = session.settings || {}
  const traffic = st.trafficThreshold ?? (st.targetHarian != null && st.periodDays != null ? st.targetHarian * st.periodDays : null)
  const plat = PLATFORM_STYLE[session.platform] || PLATFORM_STYLE.shopee
  const date = new Date(session.savedAt)
  const dateStr = date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

  return (
    <div className="bg-fill/3 rounded-xl border border-line/5 p-4 hover:border-line/10 transition-colors">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="font-semibold text-ink text-sm truncate">{session.label}</p>
            {isLatest && (
              <span className="text-xs tone-green px-1.5 py-0.5 rounded-full flex-shrink-0">terbaru</span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-1">
            <span className={`inline-flex items-center gap-1 text-xs px-1.5 py-0.5 rounded-full font-medium ${plat.color}`}>
              <PlatformIcon id={session.platform} className="w-3 h-3" />
              {session.platform === 'tiktok' ? 'TikTok' : 'Shopee'}
            </span>
            <span className="text-xs text-ink-muted flex items-center gap-1">
              <Clock className="w-3 h-3" aria-hidden="true" />{dateStr}
            </span>
          </div>
        </div>
        <div className="flex gap-1 flex-shrink-0">
          {/* Tombol ikon: nama dari aria-label (dulu hanya title), target 32px. */}
          <button type="button" onClick={() => onLoad(session)} title="Buka periode ini" aria-label={`Buka periode ${session.label}`}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-blue-400 hover:bg-accent/10 transition-colors">
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => onExport(session)} title="Export JSON" aria-label={`Export periode ${session.label} ke JSON`}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-fill/5 transition-colors">
            <Download className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={() => onDelete(session)} title="Hapus" aria-label={`Hapus periode ${session.label}`}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-danger hover:bg-danger/10 transition-colors">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Summary quadrant counts */}
      <div className="grid grid-cols-4 gap-1.5 mb-3">
        {[1, 2, 3, 4].map(q => {
          const cfg = QUADRANT_CONFIG[q]
          const count = session.summary?.[q] ?? 0
          return (
            <div key={q} className={`text-center rounded-lg py-1.5 px-1 ${cfg.tone}`} title={`Q${q} · ${cfg.short} — ${cfg.desc}`}>
              <p className="text-xs font-bold num">{count}</p>
              <p className="text-2xs leading-tight mt-0.5 truncate">Q{q} · {cfg.short}</p>
            </div>
          )
        })}
      </div>

      {/* Settings snippet */}
      <div className="text-xs text-ink-faint">
        Ambang: {traffic != null ? fmtAngka(traffic) : '—'} pengunjung · CR {st.conversionThreshold != null ? `${fmtDesimal(st.conversionThreshold, 2)}%` : '—'} · {st.periodDays != null ? `${st.periodDays} hari` : '—'}
      </div>
    </div>
  )
}

export default function HistoryPanel({ sessions, onClose, onSessionsChange, onLoad }) {
  const importRef = useRef(null)

  async function handleImport(file) {
    try {
      const session = await parseImportedSession(file)
      await saveSession({
        label: session.label,
        platform: session.platform,
        periodValue: session.periodValue ?? null,
        periodType: session.periodType ?? null,
        settings: session.settings ?? null,
        products: session.products,
      })
      await onSessionsChange()
      toast.success(`Periode "${session.label}" diimpor.`)
    } catch (e) {
      toast.error(pesanError('Gagal import file JSON.', e))
    }
  }

  // Konfirmasi menyebut nama periode (dulu "Hapus sesi ini?").
  async function handleDelete(session) {
    const ok = await confirmDialog({
      title: `Hapus periode "${session.label}"?`,
      message: 'Data produk periode ini dihapus dari workspace dan tidak bisa dikembalikan. Ekspor JSON dulu bila ingin menyimpan salinan.',
      confirmLabel: 'Hapus periode',
      danger: true,
    })
    if (!ok) return
    try {
      await deleteSession(session.id)
      await onSessionsChange()
      toast.success(`Periode "${session.label}" dihapus.`)
    } catch (e) {
      toast.error(pesanError('Gagal menghapus periode.', e))
    }
  }

  return (
    <Modal title="Riwayat Periode" subtitle={`${sessions.length} periode tersimpan`}
      onClose={onClose} maxWidth="max-w-md">
      <div className="p-4 space-y-3">
        {/* Import JSON */}
        <div className="flex justify-end">
          <button type="button" onClick={() => importRef.current?.click()} title="Import JSON"
            className="flex items-center gap-1 text-xs text-ink-muted hover:text-ink border border-line/10 rounded-lg px-2.5 py-1.5 transition-colors">
            <Upload className="w-3 h-3" aria-hidden="true" />Import JSON
          </button>
          <input ref={importRef} type="file" accept=".json" className="hidden" tabIndex={-1} aria-hidden="true"
            onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) handleImport(f) }} />
        </div>

        {/* Sessions list */}
        {sessions.length === 0 ? (
          <div className="text-center py-12 text-ink-faint">
            <Clock className="w-8 h-8 mx-auto mb-2 opacity-30" aria-hidden="true" />
            <p className="text-sm font-medium">Belum ada periode tersimpan</p>
            <p className="text-xs mt-1">Setiap upload otomatis tersimpan di sini</p>
          </div>
        ) : (
          sessions.map((s, i) => (
            <SessionCard
              key={s.id}
              session={s}
              isLatest={i === 0}
              onDelete={handleDelete}
              onExport={exportSession}
              onLoad={onLoad}
            />
          ))
        )}

        <p className="text-xs text-ink-faint leading-relaxed border-t border-line/5 pt-3">
          Saat upload data baru, sistem otomatis membandingkan dengan periode terbaru di workspace ini.
        </p>
      </div>
    </Modal>
  )
}
