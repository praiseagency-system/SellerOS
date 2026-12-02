// Buat report: pilih jenis & periode → angka dihitung SEKALI → draft tersimpan.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Store, Zap, AlertTriangle, CalendarRange, Megaphone } from 'lucide-react'
import Modal from '../../components/Modal'
import { Button, SegmentedControl } from '../../components/ui'
import { useQuadrant, PLATFORM_DEFAULTS } from '../../contexts/QuadrantContext'
import { useIdentity } from '../../contexts/IdentityContext'
import { buildRangeView } from '../../utils/quadrantAggregate'
import {
  REPORT_TYPES, DEFAULT_SHOW, monthLabel, monthRange, rangeLabel, addDays, daysBetween, prevMonth,
} from '../../utils/reportSnapshot'
import {
  listStoreMonths, adsDateBounds, gatherStoreMonthly, gatherStoreCustom, gatherAds, gatherCampaign,
  listReportableCampaigns, createReport, updateReport, friendlyReportError,
} from '../../data/reports'
import { periodsSummary } from '../../utils/campaignPeriods'
import { buildDrafts } from '../../utils/reportDrafts'

// Stopwatch progres (dipakai di event handler, bukan saat render).
const nowMs = () => Date.now()
const MAX_DAYS = 92 // rentang bebas (iklan & toko): maks. ±3 bulan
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
  const [storeRange, setStoreRange] = useState({ start: '', end: '' })
  const [campaigns, setCampaigns] = useState(null)
  const [campaignId, setCampaignId] = useState('')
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
      // Periode bebas toko: bawaan 30 hari terakhir dari data yang ada.
      if (ms.length) { const max = monthRange(ms[0]).end; setStoreRange({ start: addDays(max, -29), end: max }) }
    }).catch(() => setMonths([]))
    listReportableCampaigns().then(list => {
      setCampaigns(list)
      // Bawaan: campaign terbaru yang sudah selesai (hasilnya lengkap), lalu yang terbaru.
      const today = new Date().toISOString().slice(0, 10)
      setCampaignId((list.find(x => x.span.end < today) || list[0])?.c.id || '')
    }).catch(() => setCampaigns([]))
    adsDateBounds().then(b => {
      setBounds(b)
      const p = adsPresets(b)[0]
      if (p) setRange({ start: p.start < b.min ? b.min : p.start, end: p.end })
    }).catch(() => setBounds(null))
    return () => clearInterval(timer.current)
  }, [])

  const rng = (r) => (r.start && r.end && r.end >= r.start ? { ...r, label: rangeLabel(r.start, r.end) } : null)
  const camp = (campaigns || []).find(x => x.c.id === campaignId) || null
  const period = type === 'store_monthly' ? (month ? { ...monthRange(month), label: monthLabel(month) } : null)
    : type === 'store_custom' ? rng(storeRange)
      : type === 'campaign' ? (camp ? { ...camp.span, label: rangeLabel(camp.span.start, camp.span.end) } : null)
        : rng(range)
  const autoName = !period ? '' : type === 'campaign' ? `Campaign · ${camp.c.name}` : `${REPORT_TYPES[type].label} · ${period.label}`
  const shownName = nameTouched ? name : autoName
  const span = (type === 'ads_gmvmax' || type === 'store_custom') && period ? daysBetween(period.start, period.end) + 1 : 0
  const tooLong = span > MAX_DAYS
  const storeBounds = months?.length ? { min: `${months[months.length - 1]}-01`, max: monthRange(months[0]).end } : null

  const quadrantView = useMemo(() => {
    if (!sessions?.length) return null
    // Kuadran per BULAN: rentang bebas memakai bulan-bulan yang disentuhnya.
    const qr = type === 'store_monthly' && month ? { mode: 'month', month }
      : type === 'store_custom' && storeRange.start && storeRange.end ? { mode: 'custom', from: storeRange.start.slice(0, 7), to: storeRange.end.slice(0, 7) }
        : null
    if (!qr) return null
    try {
      const plats = availablePlatforms?.length ? availablePlatforms : ['shopee', 'tiktok']
      const v = buildRangeView(sessions, qr, plats, PLATFORM_DEFAULTS, { mappings: mappings || [] })
      return v.products.length ? v : null
    } catch { return null }
  }, [type, month, storeRange.start, storeRange.end, sessions, availablePlatforms, mappings])

  async function create() {
    if (!period || busy || tooLong) return
    setBusy(true); setErr(null); setElapsed(0)
    const t0 = nowMs()
    timer.current = setInterval(() => setElapsed(Math.round((nowMs() - t0) / 1000)), 1000)
    try {
      const snapshot = type === 'store_monthly' ? await gatherStoreMonthly({ month, brandName, quadrantView, onStep: setStep })
        : type === 'store_custom' ? await gatherStoreCustom({ start: period.start, end: period.end, brandName, quadrantView, onStep: setStep })
          : type === 'campaign' ? await gatherCampaign({ campaign: camp.c, brandName, onStep: setStep })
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
            options={[
              { value: 'store_monthly', label: 'Bulanan Toko', icon: Store },
              { value: 'store_custom', label: 'Toko · bebas', icon: CalendarRange, title: 'Toko periode bebas' },
              { value: 'ads_gmvmax', label: 'Iklan GMV Max', icon: Zap },
              { value: 'campaign', label: 'Campaign', icon: Megaphone },
            ]} />
          <p className="text-xs text-ink-faint mt-1.5">{REPORT_TYPES[type].helper}</p>
        </div>

        {type === 'store_custom' ? (
          <div>
            <p className="text-xs font-semibold text-ink-muted mb-1.5">Rentang tanggal</p>
            {months === null ? <p className="text-xs text-ink-faint">Memuat batas data toko…</p>
              : !storeBounds ? <p className="text-xs text-amber-500">Belum ada data Performa Toko. Import pesanan dulu di menu Performa Toko.</p>
                : <>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="date" aria-label="Tanggal mulai" className={field} min={storeBounds.min} max={storeBounds.max} value={storeRange.start} onChange={e => setStoreRange(r => ({ ...r, start: e.target.value }))} />
                    <input type="date" aria-label="Tanggal akhir" className={field} min={storeBounds.min} max={storeBounds.max} value={storeRange.end} onChange={e => setStoreRange(r => ({ ...r, end: e.target.value }))} />
                  </div>
                  <p className="text-[11px] text-ink-faint mt-1">Data toko tersedia {rangeLabel(storeBounds.min, storeBounds.max)}. Dibanding rentang sama panjang tepat sebelumnya. Maks. {MAX_DAYS} hari. Kuadran: {quadrantView ? `${quadrantView.products.length} produk` : 'belum di-import untuk bulan ini'}.</p>
                  {tooLong && <p className="text-[11px] text-amber-500 mt-1">Rentang {span} hari terlalu panjang — persempit ke maks. {MAX_DAYS} hari.</p>}
                </>}
          </div>
        ) : type === 'campaign' ? (
          <div>
            <label className="text-xs font-semibold text-ink-muted mb-1.5 block" htmlFor="rep-camp">Campaign</label>
            {campaigns === null ? <p className="text-xs text-ink-faint">Memuat daftar campaign…</p>
              : campaigns.length === 0 ? <p className="text-xs text-amber-500">Belum ada campaign bertanggal dengan produk. Buat di menu Campaign dulu.</p>
                : (
                  <select id="rep-camp" className={field} value={campaignId} onChange={e => setCampaignId(e.target.value)}>
                    {campaigns.map(x => <option key={x.c.id} value={x.c.id}>{x.c.name} · {rangeLabel(x.span.start, x.span.end)}</option>)}
                  </select>
                )}
            {camp && <p className="text-[11px] text-ink-faint mt-1">{periodsSummary(camp.c)} · {(camp.c.items || []).filter(i => !i.excluded).length} varian. Dibanding hari yang sama banyaknya sebelum campaign.</p>}
          </div>
        ) : type === 'store_monthly' ? (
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
                  <p className="text-[11px] text-ink-faint mt-1">Data tersedia {rangeLabel(bounds.min, bounds.max)}. Dibanding rentang sama panjang tepat sebelumnya. Maks. {MAX_DAYS} hari.</p>
                  {tooLong && <p className="text-[11px] text-amber-500 mt-1">Rentang {span} hari terlalu panjang — persempit ke maks. {MAX_DAYS} hari.</p>}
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
