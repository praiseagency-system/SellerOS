// Buat report: pilih jenis & periode → angka dihitung SEKALI → draft tersimpan.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Store, Zap, AlertTriangle } from 'lucide-react'
import Modal from '../../components/Modal'
import { Button, SegmentedControl } from '../../components/ui'
import { useQuadrant, PLATFORM_DEFAULTS } from '../../contexts/QuadrantContext'
import { useIdentity } from '../../contexts/IdentityContext'
import { buildRangeView } from '../../utils/quadrantAggregate'
import {
  REPORT_TYPES, DEFAULT_SHOW, monthLabel, monthRange, rangeLabel, addDays, daysBetween, prevMonth,
} from '../../utils/reportSnapshot'
import {
  listStoreMonths, adsDateBounds, gatherStoreMonthly, gatherAds, createReport, updateReport, friendlyReportError,
} from '../../data/reports'
import { buildDrafts } from '../../utils/reportDrafts'

const MAX_ADS_DAYS = 92
const field = 'w-full h-9 px-3 rounded-lg border border-line/10 bg-surface text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40'

function adsPresets(b) {
  if (!b) return []
  const max = b.max
  const thisMonth = `${max.slice(0, 7)}-01`
  const pm = monthRange(prevMonth(max.slice(0, 7)))
  return [
    { key: 'lastMonth', label: `Bulan lalu (${monthLabel(prevMonth(max.slice(0, 7)))})`, start: pm.start, end: pm.end },
    { key: 'thisMonth', label: 'Bulan ini s/d data terakhir', start: thisMonth, end: max },
    { key: '30d', label: '30 hari terakhir', start: addDays(max, -29), end: max },
    { key: '7d', label: '7 hari terakhir', start: addDays(max, -6), end: max },
  ].filter(p => p.end >= b.min)
}

export default function CreateReportModal({ brandName, onClose, onCreated }) {
  const { sessions, availablePlatforms, mappings } = useQuadrant() || {}
  const { profile } = useIdentity()
  const [type, setType] = useState('store_monthly')
  const [months, setMonths] = useState(null)
  const [bounds, setBounds] = useState(undefined)
  const [month, setMonth] = useState('')
  const [range, setRange] = useState({ start: '', end: '' })
  const [name, setName] = useState('')
  const [nameTouched, setNameTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [err, setErr] = useState(null)
  const timer = useRef(null)

  useEffect(() => {
    listStoreMonths().then(ms => {
      setMonths(ms)
      // Bawaan: bulan lengkap terakhir (bukan bulan berjalan) bila ada.
      const now = new Date()
      const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
      setMonth(ms.find(m => m < curYm) || ms[0] || '')
    }).catch(() => setMonths([]))
    adsDateBounds().then(b => {
      setBounds(b)
      const p = adsPresets(b)[0]
      if (p) setRange({ start: p.start < b.min ? b.min : p.start, end: p.end })
    }).catch(() => setBounds(null))
    return () => clearInterval(timer.current)
  }, [])

  const period = type === 'store_monthly'
    ? (month ? { ...monthRange(month), label: monthLabel(month) } : null)
    : (range.start && range.end && range.end >= range.start ? { ...range, label: rangeLabel(range.start, range.end) } : null)
  const autoName = period ? `${REPORT_TYPES[type].label} · ${period.label}` : ''
  const shownName = nameTouched ? name : autoName
  const span = type === 'ads_gmvmax' && period ? daysBetween(period.start, period.end) + 1 : 0
  const tooLong = span > MAX_ADS_DAYS

  const quadrantView = useMemo(() => {
    if (type !== 'store_monthly' || !month || !sessions?.length) return null
    try {
      const plats = availablePlatforms?.length ? availablePlatforms : ['shopee', 'tiktok']
      const v = buildRangeView(sessions, { mode: 'month', month }, plats, PLATFORM_DEFAULTS, { mappings: mappings || [] })
      return v.products.length ? v : null
    } catch { return null }
  }, [type, month, sessions, availablePlatforms, mappings])

  async function create() {
    if (!period || busy || tooLong) return
    setBusy(true); setErr(null); setElapsed(0)
    const t0 = Date.now()
    timer.current = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000)
    try {
      const snapshot = type === 'store_monthly'
        ? await gatherStoreMonthly({ month, brandName, quadrantView, onStep: setStep })
        : await gatherAds({ start: period.start, end: period.end, brandName, onStep: setStep })
      setStep('Menyimpan draft…')
      const id = await createReport({
        type, name: (shownName || autoName).trim(), start: period.start, end: period.end, label: period.label,
        snapshot, show: DEFAULT_SHOW, byName: profile?.name || '',
      })
      // Draft teks otomatis (aturan, tanpa AI) — seperti Pikat. Gagal di sini
      // tak membatalkan report: tim tetap bisa mengisi/mengulang dari panel.
      setStep('Menyiapkan draft teks…')
      await updateReport(id, { texts: { ...buildDrafts(snapshot), notes: '' } }).catch(() => {})
      onCreated(id)
    } catch (e) {
      setErr(friendlyReportError(e))
    } finally {
      clearInterval(timer.current)
      setBusy(false); setStep('')
    }
  }

  return (
    <Modal title="Buat report" subtitle="Angka dihitung sekali saat dibuat lalu dibekukan" onClose={busy ? () => {} : onClose} maxWidth="max-w-lg">
      <div className="p-5 space-y-4">
        <div>
          <p className="text-xs font-semibold text-ink-muted mb-1.5">Jenis report</p>
          <SegmentedControl ariaLabel="Jenis report" value={type} onChange={(v) => { setType(v); setErr(null) }}
            options={[{ value: 'store_monthly', label: 'Bulanan Toko', icon: Store }, { value: 'ads_gmvmax', label: 'Iklan GMV Max', icon: Zap }]} />
          <p className="text-xs text-ink-faint mt-1.5">{REPORT_TYPES[type].helper}</p>
        </div>

        {type === 'store_monthly' ? (
          <div>
            <label className="text-xs font-semibold text-ink-muted mb-1.5 block" htmlFor="rep-month">Bulan</label>
            {months === null ? <p className="text-xs text-ink-faint">Memuat daftar bulan…</p>
              : months.length === 0 ? <p className="text-xs text-amber-500">Belum ada data Performa Toko. Import pesanan dulu di menu Performa Toko.</p>
                : (
                  <select id="rep-month" className={field} value={month} onChange={e => setMonth(e.target.value)}>
                    {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
                  </select>
                )}
            {month && <p className="text-[11px] text-ink-faint mt-1">Dibanding {monthLabel(prevMonth(month))}. Kuadran: {quadrantView ? `${quadrantView.products.length} produk` : 'belum di-import untuk bulan ini'}.</p>}
          </div>
        ) : (
          <div>
            <p className="text-xs font-semibold text-ink-muted mb-1.5">Rentang tanggal</p>
            {bounds === undefined ? <p className="text-xs text-ink-faint">Memuat batas data GMV Max…</p>
              : !bounds ? <p className="text-xs text-amber-500">Belum ada data GMV Max di workspace ini.</p>
                : <>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {adsPresets(bounds).map(p => (
                      <button key={p.key} type="button" onClick={() => setRange({ start: p.start < bounds.min ? bounds.min : p.start, end: p.end })}
                        className={`px-2.5 py-1 rounded-full border text-xs ${range.start === (p.start < bounds.min ? bounds.min : p.start) && range.end === p.end ? 'border-accent text-accent' : 'border-line/10 text-ink-muted hover:text-ink'}`}>
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="date" aria-label="Tanggal mulai" className={field} min={bounds.min} max={bounds.max} value={range.start} onChange={e => setRange(r => ({ ...r, start: e.target.value }))} />
                    <input type="date" aria-label="Tanggal akhir" className={field} min={bounds.min} max={bounds.max} value={range.end} onChange={e => setRange(r => ({ ...r, end: e.target.value }))} />
                  </div>
                  <p className="text-[11px] text-ink-faint mt-1">Data tersedia {rangeLabel(bounds.min, bounds.max)}. Dibanding rentang sama panjang tepat sebelumnya. Maks. {MAX_ADS_DAYS} hari.</p>
                  {tooLong && <p className="text-[11px] text-amber-500 mt-1">Rentang {span} hari terlalu panjang — persempit ke maks. {MAX_ADS_DAYS} hari.</p>}
                </>}
          </div>
        )}

        <div>
          <label className="text-xs font-semibold text-ink-muted mb-1.5 block" htmlFor="rep-name">Nama report</label>
          <input id="rep-name" className={field} value={shownName} maxLength={200} placeholder="Nama report"
            onChange={e => { setNameTouched(true); setName(e.target.value) }} />
        </div>

        {busy && (
          <div className="rounded-lg bg-fill/5 px-3 py-2.5 text-xs text-ink-muted flex items-center gap-2" role="status">
            <span className="w-3.5 h-3.5 border-2 border-accent border-t-transparent rounded-full animate-spin flex-shrink-0" />
            <span className="flex-1">{step || 'Menyiapkan…'}</span>
            <span className="tabular-nums text-ink-faint">{elapsed} dtk</span>
          </div>
        )}
        {err && (
          <div className="rounded-lg tone-amber px-3 py-2.5 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" /><span>{err}</span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Batal</Button>
          <Button variant="primary" onClick={create} disabled={!period || busy || tooLong || !shownName.trim()}>
            {busy ? 'Membuat…' : err ? 'Coba lagi' : 'Buat draft'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
