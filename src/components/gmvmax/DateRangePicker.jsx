// Date range picker GMV Max (Opsi B): tombol rentang + popover berisi preset
// (Terbaru/7 hari/30 hari/Bulan ini/Semua) & kalender untuk rentang custom.
// Menggerakkan `range` di GmvMaxContext (lapisan customRange). Menggantikan
// dropdown-bulan + toggle window lama.
import { useState, useRef, useEffect } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import PeriodButton from '../ui/PeriodButton'
import { useGmvMax } from '../../contexts/GmvMaxContext'

const MONTHS_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const DOW = ['Sn', 'Sl', 'Rb', 'Km', 'Jm', 'Sb', 'Mg'] // pekan mulai Senin

const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
// Offset kolom (0=Senin .. 6=Minggu) untuk tanggal 1 bulan tsb.
const mondayOffset = (y, m) => (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7
const daysInMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate()

export default function DateRangePicker() {
  const { range, setRange, rangePresets, dateBounds, periodName } = useGmvMax()
  const [open, setOpen] = useState(false)
  const [viewOverride, setViewOverride] = useState(null) // navigasi manual bulan
  const [pending, setPending] = useState(null) // ISO awal saat memilih rentang custom
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const h = e => { if (ref.current && !ref.current.contains(e.target)) { setOpen(false); setPending(null) } }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])

  const monthFromRange = range?.end
    ? { y: +range.end.split('-')[0], m: +range.end.split('-')[1] - 1 }
    : null
  const view = viewOverride || monthFromRange

  if (!dateBounds || !range || !view) return null

  const activeKey = range.key
  const pickPreset = p => { setRange({ start: p.start, end: p.end, key: p.key }); setPending(null); setOpen(false) }
  const pickDay = d => {
    if (!pending) { setPending(d); return }
    const [a, b] = d < pending ? [d, pending] : [pending, d]
    setRange({ start: a, end: b, key: 'custom' }); setPending(null); setOpen(false)
  }
  const shiftMonth = delta => setViewOverride(() => {
    const dt = new Date(Date.UTC(view.y, view.m + delta, 1)); return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() }
  })

  const off = mondayOffset(view.y, view.m)
  const total = daysInMonth(view.y, view.m)
  const cells = [...Array(off).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)]

  return (
    <div className="relative" ref={ref}>
      {/* Pemicu gaya kartu periode Pikat (redesign Tahap 3): nama preset aktif
          kecil di atas rentang tanggal. Popover tetap sama, kini rata kanan
          karena picker duduk di kanan atas judul halaman. */}
      <PeriodButton
        open={open}
        onClick={() => { if (!open) setViewOverride(null); setOpen(o => !o) }}
        label={activeKey === 'custom' ? 'Rentang' : (rangePresets.find(p => p.key === activeKey)?.label || 'Rentang')}
        value={<span className="block max-w-[16rem] truncate">{periodName || 'Pilih rentang'}</span>}
      />

      {open && (
        <div className="absolute z-30 mt-2 right-0 flex flex-col sm:flex-row gap-0 rounded-xl bg-surface border border-line/15 shadow-pop overflow-hidden">
          {/* Layar sempit: preset di atas kalender (bertumpuk) supaya popover tak
              melewati tepi kiri layar; sm+: berdampingan seperti semula. */}
          <div className="flex flex-row flex-wrap sm:flex-col py-2 px-2 border-b sm:border-b-0 sm:border-r border-line/10 sm:min-w-[9.5rem] max-w-[16rem] sm:max-w-none">
            {rangePresets.map(p => (
              <button key={p.key} onClick={() => pickPreset(p)}
                className={`text-left text-sm px-2.5 py-1.5 rounded-md transition-colors
                  ${activeKey === p.key ? 'bg-accent/10 text-accent font-medium' : 'text-ink-muted hover:text-ink hover:bg-fill/5'}`}>
                {p.label}
              </button>
            ))}
            <div className={`text-left text-sm px-2.5 py-1.5 rounded-md ${activeKey === 'custom' ? 'bg-accent/10 text-accent font-medium' : 'text-ink-faint'}`}>
              Custom {pending ? '· pilih akhir' : '· klik kalender'}
            </div>
          </div>

          <div className="p-3 w-[16rem]">
            <div className="flex items-center justify-between mb-2">
              <button onClick={() => shiftMonth(-1)} className="p-1 rounded hover:bg-fill/5" aria-label="Bulan sebelumnya">
                <ChevronLeft className="w-4 h-4 text-ink-muted" />
              </button>
              <span className="text-sm font-medium text-ink">{MONTHS_ID[view.m]} {view.y}</span>
              <button onClick={() => shiftMonth(1)} className="p-1 rounded hover:bg-fill/5" aria-label="Bulan berikutnya">
                <ChevronRight className="w-4 h-4 text-ink-muted" />
              </button>
            </div>
            <div className="grid grid-cols-7 gap-0.5">
              {DOW.map(d => <div key={d} className="text-[11px] text-ink-faint text-center py-1">{d}</div>)}
              {cells.map((d, i) => {
                if (!d) return <div key={`e${i}`} />
                const day = iso(view.y, view.m, d)
                const inRange = day >= range.start && day <= range.end
                const isEdge = day === range.start || day === range.end
                const isPending = day === pending
                return (
                  <button key={day} onClick={() => pickDay(day)}
                    className={`text-xs text-center py-1.5 rounded-md transition-colors
                      ${isEdge || isPending ? 'bg-accent text-white font-medium'
                        : inRange ? 'bg-accent/10 text-accent'
                        : 'text-ink-muted hover:bg-fill/10'}`}>
                    {d}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
