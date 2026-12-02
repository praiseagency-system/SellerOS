import { useState, useEffect, useRef, useMemo } from 'react'
import { Calendar, Layers, CalendarRange, ChevronLeft, ChevronRight } from 'lucide-react'
import PeriodButton from './ui/PeriodButton'

// Pemilih bulan grid bertema gelap (dipakai Performa Toko + Import Kuadran).
// value  : { mode:'month'|'lifetime'|'custom', month:'YYYY-MM'|null, from, to }
// onChange(value)
// allowCustom   : izinkan rentang bulan (klik bulan awal lalu bulan akhir).
// enabledMonths : array 'YYYY-MM' yang boleh dipilih. null = SEMUA bulan boleh
//                 (mode import — data belum ada, bebas pilih periode).
// allowLifetime : tampilkan opsi Lifetime (mode filter tampilan).
// years         : daftar tahun untuk navigasi (default: dari enabledMonths / tahun ini ±1).
// align         : 'left' | 'right' — arah munculnya dropdown.
const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const monthLabel = (ym) => { const [y, m] = ym.split('-'); return `${MONTHS_ID[+m - 1]} ${y}` }

export default function MonthPicker({
  value, onChange, enabledMonths = null, allowLifetime = false, allowCustom = false,
  years: yearsProp = null, align = 'right', placeholder = 'Pilih bulan',
  lifetimeLabel = 'Lifetime',
}) {
  const [open, setOpen] = useState(false)
  // Saat memilih rentang: bulan awal yang sudah diklik, menunggu bulan akhir.
  const [pendingFrom, setPendingFrom] = useState(null)
  const ref = useRef(null)
  const thisYear = new Date().getFullYear()

  const years = useMemo(() => {
    if (yearsProp?.length) return [...new Set(yearsProp.map(String))].sort()
    if (enabledMonths?.length) return [...new Set(enabledMonths.map(m => m.slice(0, 4)))].sort()
    return [thisYear - 1, thisYear, thisYear + 1].map(String)
  }, [yearsProp, enabledMonths, thisYear])

  const [viewYear, setViewYear] = useState(
    () => (value?.month ? value.month.slice(0, 4) : years[years.length - 1]) || String(thisYear))

  useEffect(() => {
    function onDoc(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    function onKey(e) { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey) }
  }, [])

  const yi = years.indexOf(viewYear)
  const label =
    value?.mode === 'month' && value.month ? monthLabel(value.month)
      : value?.mode === 'custom' && value.from && value.to
        ? (value.from === value.to ? monthLabel(value.from) : `${monthLabel(value.from)} – ${monthLabel(value.to)}`)
        : value?.mode === 'custom' ? 'Pilih rentang'
          : (allowLifetime ? lifetimeLabel : placeholder)

  // Klik bulan: di mode custom jadi awal→akhir, selain itu langsung satu bulan.
  function pickMonthCell(ym) {
    if (value?.mode !== 'custom') { onChange({ mode: 'month', month: ym }); setOpen(false); return }
    if (!pendingFrom) { setPendingFrom(ym); return }
    const [from, to] = pendingFrom <= ym ? [pendingFrom, ym] : [ym, pendingFrom]
    setPendingFrom(null)
    onChange({ mode: 'custom', month: null, from, to })
    setOpen(false)
  }
  // enabledMonths null → semua bulan aktif (mode import).
  const has = (mm) => enabledMonths == null || enabledMonths.includes(`${viewYear}-${mm}`)

  return (
    <div ref={ref} className="relative">
      {/* Pemicu gaya kartu periode Pikat (redesign Tahap 2): label mode kecil
          di atas nilai tebal. Logika picker di bawah tidak berubah. */}
      <PeriodButton
        className="w-full"
        open={open}
        onClick={() => setOpen(o => !o)}
        label={value?.mode === 'month' && value.month ? 'Bulanan'
          : value?.mode === 'custom' ? 'Rentang'
            : allowLifetime ? 'Semua periode' : 'Periode'}
        value={label}
      />
      {open && (
        <div className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} mt-2 z-50 flex glass-modal rounded-2xl overflow-hidden min-w-[320px]`}>
          {(allowLifetime || allowCustom) && (
            <div className="w-28 flex-shrink-0 border-r border-line/10 p-1.5 space-y-0.5">
              <button onClick={() => setPendingFrom(null)}
                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors ${
                  value?.mode === 'month' ? 'bg-blue-600/15 text-blue-500' : 'text-ink-muted hover:bg-fill/5'}`}>
                <Calendar className="w-3.5 h-3.5" /> Per Bulan
              </button>
              {allowLifetime && (
                <button onClick={() => { setPendingFrom(null); onChange({ mode: 'lifetime', month: null }); setOpen(false) }}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors ${
                    value?.mode === 'lifetime' ? 'bg-blue-600/15 text-blue-500' : 'text-ink-muted hover:bg-fill/5'}`}>
                  <Layers className="w-3.5 h-3.5" /> {lifetimeLabel}
                </button>
              )}
              {allowCustom && (
                <button onClick={() => { setPendingFrom(null); onChange({ mode: 'custom', month: null, from: null, to: null }) }}
                  className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors ${
                    value?.mode === 'custom' ? 'bg-blue-600/15 text-blue-500' : 'text-ink-muted hover:bg-fill/5'}`}>
                  <CalendarRange className="w-3.5 h-3.5" /> Custom
                </button>
              )}
            </div>
          )}
          <div className="p-3 flex-1">
            <div className="flex items-center justify-between mb-2.5">
              <button disabled={yi <= 0} onClick={() => setViewYear(years[yi - 1])}
                className="text-ink-faint hover:text-ink disabled:opacity-30"><ChevronLeft className="w-4 h-4" /></button>
              <span className="text-sm font-bold text-ink-strong">{viewYear}</span>
              <button disabled={yi >= years.length - 1} onClick={() => setViewYear(years[yi + 1])}
                className="text-ink-faint hover:text-ink disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {MONTHS_ID.map((m, i) => {
                const mm = String(i + 1).padStart(2, '0')
                const ym = `${viewYear}-${mm}`
                const enabled = has(mm)
                const inRange = value?.mode === 'custom' && value.from && value.to && ym >= value.from && ym <= value.to
                const active = (value?.mode === 'month' && value.month === ym) || pendingFrom === ym || inRange
                return (
                  <button key={mm} disabled={!enabled}
                    onClick={() => pickMonthCell(ym)}
                    className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                      active ? 'bg-blue-600 text-white'
                        : enabled ? 'bg-fill/5 text-ink hover:bg-fill/10'
                        : 'text-ink-faint/40 cursor-not-allowed'}`}>
                    {m}
                  </button>
                )
              })}
            </div>
            {value?.mode === 'custom' && (
              <p className="text-[10px] text-blue-400 mt-2.5">
                {pendingFrom ? `Mulai ${monthLabel(pendingFrom)} — pilih bulan akhir.` : 'Klik bulan awal, lalu bulan akhir.'}
              </p>
            )}
            {enabledMonths != null && value?.mode !== 'custom' && (
              <p className="text-[10px] text-ink-faint mt-2.5">Bulan terang = ada datanya.</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
