import { TableScroll, usePaged, Pager } from '../components/ui/DataTable'
import { useState, useMemo, useEffect } from 'react'
import {
  Upload, TrendingUp, Store, CalendarRange, CalendarDays, Sparkles, AlertTriangle,
  Package, Tags, Clock, MapPin, CreditCard, Truck,
  ShoppingCart, Users, Receipt, XCircle, Trophy, Award,
} from 'lucide-react'
import UiKpiCard, { Delta } from '../components/ui/KpiCard'
import { CHART_TOOLTIP, CHART_GRID, CHART_AXIS } from '../utils/chartTheme'
import { fmtRp, fmtRpRingkas, fmtAngka, fmtPersen, fmtPersenTanda, fmtDesimal } from '../utils/format'
import HeaderSlot from '../components/ui/HeaderSlot'
import Button from '../components/ui/Button'
import { SkeletonKpi } from '../components/ui/Skeleton'
import {
  ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, LineChart, Line,
  ComposedChart, XAxis, YAxis, Tooltip, Legend, CartesianGrid, ReferenceLine,
} from 'recharts'
import { blendedLogistics } from '../utils/storeData'
import { loadStore } from '../data/storeDataset'
import { computeStore, quickInsights, marketplaceOf } from '../utils/storeAnalytics'
import { listVouchers } from '../data/vouchers'
import { matchVouchersToAmount } from '../utils/voucher'
import MonthPicker from '../components/MonthPicker'
import SegmentedControl from '../components/ui/SegmentedControl'

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const monthKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const monthLabel = (ym) => { const [y, m] = ym.split('-'); return `${MONTHS_ID[+m - 1]} ${y}` }
// Rangkum error Supabase jadi teks yang bisa dibaca (message + code + hint).
const supaErr = (e) => [e?.message, e?.code && `(${e.code})`, e?.hint].filter(Boolean).join(' ') || 'error tak dikenal'

// Warna platform untuk SVG grafik (atribut fill tak bisa membaca token CSS) —
// cermin token --c-shopee/--c-tiktok di index.css: Shopee oranye merek, TikTok
// cyan-600 (lolos 3:1 sebagai grafik di dark & light). Titik/teks HTML memakai
// kelas token `bg-shopee`/`text-tiktok` (MP_DOT).
const MP_COLOR = { Shopee: '#ee4d2d', TikTok: '#0891b2', Tokopedia: '#22c55e' }
const MP_DOT = { Shopee: 'bg-shopee', TikTok: 'bg-tiktok', Tokopedia: 'bg-success' }
// Satu pemformat (utils/format.js) untuk KPI, sumbu, tabel: "Rp 12,3 Jt" —
// dulu sumbu "Rp12.3jt" vs KPI "Rp 12,3 Jt". Nilai kosong tampil "—", bukan 0.
const fmtRpShort = fmtRpRingkas
const fmtNum = fmtAngka
const pct = n => (n == null ? '—' : fmtPersenTanda(n, 1))
const growthCls = n => (n == null ? 'text-ink-faint' : n >= 0 ? 'text-up' : 'text-down')
// Irisan "sisa" donut (Tanpa voucher): abu semi-transparan yang terlihat di
// dark & light (dulu rgba putih 8% → hilang di mode terang).
const REST_FILL = '#8884'
// Label sumbu grafik bernama (Pareto: dua sumbu).
const axisLabel = (value, side = 'left') => ({
  value, angle: side === 'left' ? -90 : 90, position: side === 'left' ? 'insideLeft' : 'insideRight',
  style: { fill: CHART_AXIS, fontSize: 11, textAnchor: 'middle' },
})

// Import data toko pindah ke menu Import Data terpusat (2026-12-03): tombol
// Import di sini membuka menu itu dengan tipe "Pesanan Toko" terpilih.
export default function StorePerformancePage({ onNavigate }) {
  const [store, setStore] = useState({ files: [], lines: [] })
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('ringkasan')
  // Gagal MEMUAT (mis. timeout 57014) ≠ belum ada data: tanpa pembeda ini layar
  // kosong "Upload sekali…" muncul padahal datanya utuh di server.
  const [loadError, setLoadError] = useState(null)
  const [reloadTick, setReloadTick] = useState(0)
  const [mpFilter, setMpFilter] = useState('all')
  const [period, setPeriod] = useState({ mode: 'lifetime', month: null })  // { mode:'lifetime'|'month', month:'YYYY-MM' }
  const [vouchers, setVouchers] = useState([])
  const goImport = () => onNavigate?.('import', { tipe: 'toko' })

  // Muat voucher (untuk cocokkan nominal voucher pesanan → nama voucher).
  useEffect(() => {
    let active = true
    listVouchers().then(vs => { if (active) setVouchers(vs) }).catch(() => {})
    return () => { active = false }
  }, [])

  // Muat dataset toko dari Supabase (di-scope ke workspace aktif).
  useEffect(() => {
    let active = true
    loadStore({ force: reloadTick > 0 })
      .then(s => { if (active) { setStore(s); setLoadError(null) } })
      .catch(e => { console.error(e); if (active) setLoadError(supaErr(e)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadTick])
  const retryLoad = () => { setLoading(true); setLoadError(null); setReloadTick(t => t + 1) }

  // Bulan yang ADA datanya (YYYY-MM), untuk pemilih periode Per Bulan/Lifetime.
  const monthOptions = useMemo(
    () => [...new Set(store.lines.map(l => monthKey(l.t)))].sort(),
    [store])
  // Baris sesuai periode terpilih (Lifetime = semua; Per Bulan = 1 bulan).
  const periodLines = useMemo(() => {
    if (period.mode === 'month' && period.month) return store.lines.filter(l => monthKey(l.t) === period.month)
    return store.lines
  }, [store, period])

  // Daftar marketplace yang ada di periode terpilih (untuk filter bila >1 sumber).
  const mpOptions = useMemo(() => [...new Set(periodLines.map(marketplaceOf))].sort(), [periodLines])
  const mp = mpOptions.includes(mpFilter) ? mpFilter : 'all'

  const stats = useMemo(() => {
    const lines = mp === 'all' ? periodLines : periodLines.filter(l => marketplaceOf(l) === mp)
    return lines.length ? computeStore(lines) : null
  }, [periodLines, mp])
  const insights = useMemo(() => (stats ? quickInsights(stats) : []), [stats])
  // Pembanding delta KPI: hanya mode Per Bulan & bila bulan sebelumnya ADA di
  // data (memakai computeStore yang sama atas baris bulan itu). Lifetime tak
  // punya pembanding → delta tidak dirender.
  const prevMonth = period.mode === 'month' && period.month
    ? monthOptions[monthOptions.indexOf(period.month) - 1] ?? null
    : null
  const prevStats = useMemo(() => {
    if (!prevMonth) return null
    const lines = store.lines.filter(l => monthKey(l.t) === prevMonth && (mp === 'all' || marketplaceOf(l) === mp))
    return lines.length ? computeStore(lines) : null
  }, [store, prevMonth, mp])

  // Estimasi biaya logistik (LSF) dari order TikTok pada periode terpilih.
  const tiktokLSF = useMemo(() => blendedLogistics({ ...store, lines: periodLines }), [store, periodLines])

  const TABS = [
    { id: 'ringkasan', label: 'Ringkasan', icon: Sparkles },
    { id: 'marketplace', label: 'Marketplace', icon: Store },
    { id: 'mingguan', label: 'Mingguan', icon: CalendarRange },
    { id: 'bulanan', label: 'Bulanan', icon: CalendarDays },
    { id: 'produk', label: 'Produk', icon: Package },
    // Tab Kategori selalu ada; bila file tak punya kolom kategori, isinya
    // menjelaskan alasannya (dulu tab hilang diam-diam).
    { id: 'kategori', label: 'Kategori', icon: Tags },
    { id: 'waktu', label: 'Waktu', icon: Clock },
    { id: 'lokasi', label: 'Lokasi', icon: MapPin },
    { id: 'transaksi', label: 'Transaksi', icon: CreditCard },
  ]

  return (
    <div className="px-4 sm:px-6 py-5 sm:py-6">
      {/* Header (redesign Pikat Tahap 4): pemilih periode + Import pindah ke
          kanan atas judul; status data jadi baris meta di bawahnya. Dulu satu
          baris di dalam konten yang terjepit di layar HP. */}
      <HeaderSlot meta={store.files.length > 0 ? (
        <span>
          <span className="font-semibold text-ink-muted">{store.files.length} file</span>
          {' · '}{fmtNum(store.lines.length)} baris
          {monthOptions.length > 1 && <span> · data {monthLabel(monthOptions[0])}–{monthLabel(monthOptions.at(-1))}</span>}
          {store.dupRemoved > 0 && <span className="text-warning-fg"> · {fmtNum(store.dupRemoved)} duplikat digabung</span>}
        </span>
      ) : (
        <span>{loading ? 'Memuat data toko…' : 'Belum ada data terimport'}</span>
      )}>
        {monthOptions.length > 0 && (
          <MonthPicker enabledMonths={monthOptions} allowLifetime value={period} onChange={setPeriod} align="right" />
        )}
        <Button variant="primary" icon={Upload} onClick={goImport} className="!h-[50px] rounded-xl">
          Import Data
        </Button>
      </HeaderSlot>

      {loading ? (
        // Skeleton bentuk tab Ringkasan (8 kartu KPI) — pemuatan bisa ±20 dtk.
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3" role="status" aria-label="Memuat data toko">
          {Array.from({ length: 8 }).map((_, i) => <SkeletonKpi key={i} />)}
        </div>
      ) : loadError && !store.lines.length ? (
        <div className="mt-6 bg-surface rounded-2xl border border-red-500/25 shadow-sm flex flex-col items-center justify-center text-center p-12 min-h-[260px]" role="alert">
          <div className="w-12 h-12 rounded-2xl bg-danger/10 flex items-center justify-center mb-3">
            <AlertTriangle className="w-6 h-6 text-danger" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-ink">Data toko gagal dimuat</p>
          <p className="text-xs text-ink-faint mt-1 max-w-[340px]">
            Datanya tidak hilang — server sedang lambat atau memutus permintaan. Coba lagi sebentar lagi.
          </p>
          <p className="text-2xs text-ink-faint mt-2 max-w-[340px] [overflow-wrap:anywhere]">Detail teknis: {loadError}</p>
          <Button variant="primary" onClick={retryLoad} className="mt-4">Coba lagi</Button>
        </div>
      ) : !stats ? (
        <div className="mt-6 bg-surface rounded-2xl border border-line/10 shadow-sm flex flex-col items-center justify-center text-center p-12 min-h-[260px]">
          <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center mb-3">
            <TrendingUp className="w-6 h-6 text-accent" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-ink">Upload sekali, dashboard langsung jadi</p>
          <p className="text-xs text-ink-faint mt-1 max-w-[280px]">Deteksi marketplace, normalisasi, pembagian mingguan, dan analitik — semua otomatis tanpa setup.</p>
          <Button variant="primary" icon={Upload} onClick={goImport} className="mt-4">Import Data</Button>
        </div>
      ) : (
        <>
          {/* Filter marketplace — hanya muncul bila ada >1 sumber */}
          {mpOptions.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-ink-muted">Marketplace:</span>
              <SegmentedControl size="sm" ariaLabel="Filter marketplace" value={mp} onChange={setMpFilter}
                options={['all', ...mpOptions].map(opt => ({ value: opt, label: opt === 'all' ? 'Semua' : opt }))} />
            </div>
          )}

          {/* Tabs */}
          <div className={`${mpOptions.length > 1 ? 'mt-4' : ''} mb-4 flex items-center gap-3 flex-wrap`}>
            <SegmentedControl ariaLabel="Analisis Performa Toko" value={tab} onChange={setTab}
              options={TABS.map(t => ({ value: t.id, label: t.label, icon: t.icon }))} />
            <span className="ml-auto text-xs text-ink-faint">{stats.months.join(', ')}</span>
          </div>

          {tab === 'ringkasan' && <Ringkasan stats={stats} insights={insights} prev={prevStats} prevLabel={prevMonth ? monthLabel(prevMonth) : null} />}
          {tab === 'marketplace' && <Marketplace stats={stats} />}
          {tab === 'mingguan' && <Mingguan stats={stats} />}
          {tab === 'bulanan' && <Bulanan stats={stats} isSingleMonth={period.mode === 'month'} onLifetime={() => setPeriod({ mode: 'lifetime', month: null })} />}
          {tab === 'produk' && <Produk stats={stats} />}
          {tab === 'kategori' && <Kategori stats={stats} />}
          {tab === 'waktu' && <Waktu stats={stats} />}
          {tab === 'lokasi' && <Lokasi stats={stats} mp={mp} lsf={tiktokLSF} />}
          {tab === 'transaksi' && <Transaksi stats={stats} vouchers={vouchers} />}
        </>
      )}

    </div>
  )
}

// Kartu KPI Performa Toko. Compact sejak 2026-07-12; redesign Pikat Tahap 4
// (2026-12-02, user: "ya, ganti semua") → KpiCard gaya Pikat bertile ikon.
// Nada ikon netral (audit UI 2026-12-20): dulu 8 kartu = 8 hue yang tidak
// bermakna. Hanya KPI hero yang memakai aksen.
function KpiCard({ label, value, sub, icon, tone = 'muted', ...rest }) {
  return <UiKpiCard label={label} value={value} sub={sub || null} icon={icon} tone={tone} {...rest} />
}

// Keadaan kosong per tab — tab tetap terlihat dan menjelaskan kenapa kosong.
function EmptyTab({ icon: Icon = Package, title, children }) {
  return (
    <div className="bg-surface rounded-2xl border border-line/10 shadow-card flex flex-col items-center justify-center text-center p-10 min-h-[220px]">
      <div className="w-11 h-11 rounded-2xl bg-fill/5 flex items-center justify-center mb-3">
        <Icon className="w-5 h-5 text-ink-faint" aria-hidden="true" />
      </div>
      <p className="text-sm font-medium text-ink">{title}</p>
      <p className="text-xs text-ink-faint mt-1 max-w-[360px] leading-relaxed">{children}</p>
    </div>
  )
}

// Delta selisih poin persen untuk tingkat pembatalan (bukan % perubahan).
const fmtPpDelta = v => `${fmtDesimal(v, 1)} pp`

function Ringkasan({ stats, insights, prev, prevLabel }) {
  const o = stats.overview
  const p = prev?.overview
  // Delta hanya bila ada pembanding (mode Per Bulan + bulan sebelumnya ada).
  const d = (key, opts = {}) => (p ? { cur: o[key], prev: p[key], ...opts } : { delta: null })
  return (
    <div className="space-y-3">
      {prevLabel && p && <p className="text-xs text-ink-faint">Perubahan ▲▼ dibanding {prevLabel}.</p>}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        {/* Hero: satu titik fokus halaman (dulu 8 kartu identik). */}
        <KpiCard hero icon={TrendingUp} tone="blue" label="Total GMV" value={fmtRpShort(o.gmv)} valueTitle={fmtRp(o.gmv)} sub={fmtRp(o.gmv)} {...d('gmv')} />
        <KpiCard icon={ShoppingCart} label="Total Pesanan" value={fmtNum(o.orders)} {...d('orders', { fmtDelta: fmtNum })} />
        <KpiCard icon={Users} label="Total Pembeli" value={fmtNum(o.buyers)} {...d('buyers', { fmtDelta: fmtNum })} />
        <KpiCard icon={Package} label="Unit Terjual" value={fmtNum(o.units)} {...d('units', { fmtDelta: fmtNum })} />
        <KpiCard icon={Receipt} label="AOV (Nilai/Pesanan)" value={fmtRp(o.aov)} {...d('aov', { fmtDelta: fmtRp })} />
        <KpiCard icon={Tags} label="ASP (Harga/Unit)" value={fmtRp(o.asp)} {...d('asp', { fmtDelta: fmtRp })} />
        <KpiCard icon={XCircle} label="Tingkat Pembatalan" value={fmtPersen(o.cancelRate)}
          {...(p ? { delta: <Delta cur={o.cancelRate} prev={p.cancelRate} fmt={fmtPpDelta} goodDown percent={false} /> } : { delta: null })} />
        <KpiCard icon={Store} label="Marketplace" value={fmtNum(stats.marketplaces.length)} sub={stats.marketplaces.map(m => m.name).join(', ')} delta={null} />
      </div>

      <div className="bg-surface rounded-2xl border border-line/10 shadow-card p-4">
        {/* "Insight otomatis": kalimat dari aturan (storeAnalytics.quickInsights),
            bukan model AI — label "AI Insights" menjanjikan hal lain. */}
        <h2 className="text-sm font-semibold text-ink-strong flex items-center gap-2 mb-2.5"><Sparkles className="w-4 h-4 text-accent" aria-hidden="true" /> Insight otomatis</h2>
        <ul className="space-y-1.5">
          {insights.map((t, i) => (
            <li key={i} className="flex gap-2 text-body-sm text-ink-muted leading-snug">
              <span className="text-accent mt-0.5" aria-hidden="true">•</span>{t}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function Marketplace({ stats }) {
  const data = stats.marketplaces
  if (!stats.flags.hasMultiMarketplace && data.length === 1) {
    // tetap tampilkan, tapi tanpa donut perbandingan jika cuma 1
  }
  const donut = data.map(m => ({ name: m.name, value: Math.round(m.gmv) }))
  const total = data.reduce((sum, m) => sum + (m.gmv || 0), 0)
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
          <h2 className="text-sm font-semibold text-ink-strong">Kontribusi GMV</h2>
          <p className="text-xs text-ink-faint mt-0.5 mb-3">Total <span className="num font-semibold text-ink">{fmtRp(total)}</span></p>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={donut} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
                {donut.map(d => <Cell key={d.name} fill={MP_COLOR[d.name] || '#6b7280'} />)}
              </Pie>
              <Tooltip formatter={v => fmtRp(v)} contentStyle={CHART_TOOLTIP} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
          <h2 className="text-sm font-semibold text-ink-strong mb-3">GMV per Marketplace</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data} layout="vertical" margin={{ left: 10 }}>
              <XAxis type="number" tickFormatter={fmtRpShort} tick={{ fontSize: 11, fill: CHART_AXIS }} />
              <YAxis type="category" dataKey="name" width={80} tick={{ fontSize: 12, fill: CHART_AXIS }} />
              <Tooltip formatter={v => fmtRp(v)} contentStyle={CHART_TOOLTIP} />
              <Bar dataKey="gmv" radius={[0, 6, 6, 0]}>
                {data.map(d => <Cell key={d.name} fill={MP_COLOR[d.name] || '#6b7280'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
        <TableScroll>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-faint border-b border-line/8">
              <th className="py-2 pr-3 font-medium">Marketplace</th>
              <th className="py-2 px-3 font-medium text-right">GMV</th>
              <th className="py-2 px-3 font-medium text-right">Pesanan</th>
              <th className="py-2 px-3 font-medium text-right">Unit</th>
              <th className="py-2 px-3 font-medium text-right">AOV</th>
              <th className="py-2 pl-3 font-medium text-right">Kontribusi</th>
            </tr>
          </thead>
          <tbody>
            {data.map(m => (
              <tr key={m.name} className="border-b border-line/5">
                <td className="py-2.5 pr-3 font-medium text-ink flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${MP_DOT[m.name] || 'bg-fill/40'}`} aria-hidden="true" />{m.name}
                </td>
                <td className="py-2.5 px-3 text-right num text-ink-strong">{fmtRp(m.gmv)}</td>
                <td className="py-2.5 px-3 text-right num">{fmtNum(m.orders)}</td>
                <td className="py-2.5 px-3 text-right num">{fmtNum(m.units)}</td>
                <td className="py-2.5 px-3 text-right num">{fmtRp(m.aov)}</td>
                <td className="py-2.5 pl-3 text-right num text-blue-400 font-semibold">{fmtPersen(m.share)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </TableScroll>
      </div>
    </div>
  )
}

function Mingguan({ stats }) {
  const data = stats.weekly.map(w => ({ ...w, name: `Minggu ${w.week}` }))
  return (
    <div className="space-y-3">
      <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
        <h2 className="text-sm font-semibold text-ink-strong mb-3">Tren GMV Mingguan</h2>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={data} margin={{ left: 5, right: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID} />
            <XAxis dataKey="name" tick={{ fontSize: 12, fill: CHART_AXIS }} />
            <YAxis tickFormatter={fmtRpShort} tick={{ fontSize: 11, fill: CHART_AXIS }} />
            <Tooltip formatter={v => fmtRp(v)} contentStyle={CHART_TOOLTIP} />
            <Line type="monotone" dataKey="gmv" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 4 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {data.map(w => (
          <div key={w.week} className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
            <p className="text-sm font-semibold text-ink-strong mb-2">{w.name}</p>
            <p className="text-lg font-bold text-ink-strong num">{fmtRpShort(w.gmv)}</p>
            <p className="text-2xs text-ink-faint">{fmtRp(w.gmv)}</p>
            <div className="grid grid-cols-3 gap-2 mt-3 text-center">
              <div>
                <p className="text-2xs text-ink-faint">GMV</p>
                <p className={`text-xs font-semibold num ${growthCls(w.growthGmv)}`}>{pct(w.growthGmv)}</p>
              </div>
              <div>
                <p className="text-2xs text-ink-faint">Pesanan</p>
                <p className={`text-xs font-semibold num ${growthCls(w.growthOrders)}`}>{pct(w.growthOrders)}</p>
              </div>
              <div>
                <p className="text-2xs text-ink-faint">AOV</p>
                <p className={`text-xs font-semibold num ${growthCls(w.growthAov)}`}>{pct(w.growthAov)}</p>
              </div>
            </div>
            <div className="flex justify-between text-2xs text-ink-faint mt-3 pt-2 border-t border-line/8">
              <span>{fmtNum(w.orders)} pesanan</span><span>{fmtNum(w.units)} unit</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// Status bulan (lihat computeMonthly): dinilai dari GMV/hari vs median
// bulan penuh, jadi bulan berjalan yang baru beberapa hari tetap adil.
const MONTH_STATUS = {
  low:    { label: 'Di bawah median', bar: '#ef4444', cls: 'text-red-400 bg-red-500/10' },
  normal: { label: 'Normal',             bar: '#3b82f6', cls: 'text-ink-muted bg-fill/8' },
  high:   { label: 'Di atas median',     bar: '#22c55e', cls: 'text-green-400 bg-green-500/10' },
  empty:  { label: 'Tidak ada data',     bar: '#6b7280', cls: 'text-ink-faint bg-fill/8' },
}

function Bulanan({ stats, isSingleMonth, onLifetime }) {
  const rows = stats.monthly
  if (isSingleMonth || rows.length < 2) {
    return (
      <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-8 text-center">
        <CalendarDays className="w-6 h-6 text-blue-400 mx-auto mb-2" />
        <p className="text-sm font-medium text-ink">Perbandingan bulanan butuh lebih dari 1 bulan data</p>
        <p className="text-xs text-ink-faint mt-1">
          {isSingleMonth ? 'Periode yang dipilih hanya 1 bulan.' : 'Data yang ada baru mencakup 1 bulan.'}
        </p>
        {isSingleMonth && <Button variant="primary" onClick={onLifetime} className="mt-4">Lihat Lifetime</Button>}
      </div>
    )
  }

  const low = rows.filter(r => r.status === 'low').sort((a, b) => a.vsMedian - b.vsMedian)
  const filled = rows.filter(r => !r.empty)
  const best = [...filled].sort((a, b) => b.gmvPerDay - a.gmvPerDay)[0]
  const worst = [...filled].sort((a, b) => a.gmvPerDay - b.gmvPerDay)[0]
  const partials = rows.filter(r => r.partial)

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <KpiCard icon={CalendarDays} tone="blue" label="Median GMV/Bulan" value={fmtRpShort(rows.medianGmv)} sub={`${fmtRpShort(rows.medianPerDay)}/hari`} />
        <KpiCard icon={Trophy} tone="green" label="Bulan Terbaik" value={best.label} sub={`${fmtRpShort(best.gmvPerDay)}/hari`} />
        <KpiCard icon={AlertTriangle} tone="red" label="Bulan Terlemah" value={worst.label} sub={`${fmtRpShort(worst.gmvPerDay)}/hari · ${pct(worst.vsMedian)}`} />
        <KpiCard icon={XCircle} tone="amber" label="Bulan di Bawah Median" value={`${low.length} dari ${filled.length}`} sub={low.map(r => r.label).join(', ') || 'Tidak ada'} />
      </div>

      <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-3">
          <h3 className="text-sm font-semibold text-ink-strong">Tren GMV Bulanan</h3>
          <div className="flex flex-wrap gap-3 text-[11px] text-ink-faint">
            {['low', 'normal', 'high'].map(k => (
              <span key={k} className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm" style={{ background: MONTH_STATUS[k].bar }} />{MONTH_STATUS[k].label}
              </span>
            ))}
            <span className="flex items-center gap-1.5"><span className="w-4 border-t border-dashed border-amber-400" />Median</span>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={rows} margin={{ left: 5, right: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID} vertical={false} />
            {/* "Jan 2026" → "Jan 26"; recharts membuang label sendiri bila layar sempit */}
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#aaa' }} tickFormatter={l => l.replace(/ 20(\d\d)$/, ' $1')} interval="preserveStartEnd" minTickGap={6} />
            <YAxis tickFormatter={fmtRpShort} tick={{ fontSize: 11, fill: '#888' }} />
            <Tooltip
              contentStyle={CHART_TOOLTIP}
              cursor={{ fill: 'rgba(148,163,184,0.08)' }}
              formatter={(v, _n, p) => [fmtRp(v), p.payload.partial ? `GMV (parsial, ${p.payload.activeDays}/${p.payload.daysInMonth} hari)` : 'GMV']}
            />
            <ReferenceLine y={rows.medianGmv} stroke="#f59e0b" strokeDasharray="4 4" />
            <Bar dataKey="gmv" radius={[6, 6, 0, 0]}>
              {rows.map(r => <Cell key={r.month} fill={MONTH_STATUS[r.status].bar} fillOpacity={r.partial ? 0.45 : 1} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <p className="text-[11px] text-ink-faint mt-2">
          Status dinilai dari <span className="text-ink-muted">GMV per hari</span> dibanding median bulan penuh (±10%). Median dipakai supaya bulan puncak tidak mengangkat patokan, dan GMV per hari supaya bulan yang datanya belum sebulan penuh tetap adil.
          {partials.length > 0 && <> Batang pudar = data parsial ({partials.map(r => r.label).join(', ')}).</>}
        </p>
      </div>

      <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
        <TableScroll>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-faint border-b border-line/8">
              <th className="py-2 pr-3 font-medium">Bulan</th>
              <th className="py-2 px-3 font-medium text-right">GMV</th>
              <th className="py-2 px-3 font-medium text-right">vs Bln Lalu</th>
              <th className="py-2 px-3 font-medium text-right">Pesanan</th>
              <th className="py-2 px-3 font-medium text-right">vs Bln Lalu</th>
              <th className="py-2 px-3 font-medium text-right">AOV</th>
              <th className="py-2 px-3 font-medium text-right">GMV/Hari</th>
              <th className="py-2 px-3 font-medium text-right">vs Median</th>
              <th className="py-2 pl-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.month} className={`border-b border-line/5 ${r.status === 'low' ? 'bg-red-500/[0.04]' : ''}`}>
                <td className="py-2.5 pr-3 font-medium text-ink whitespace-nowrap">
                  {r.label}
                  {r.partial && <span className="ml-1.5 text-[10px] text-amber-400">{r.activeDays}/{r.daysInMonth} hr</span>}
                </td>
                <td className="py-2.5 px-3 text-right tabular-nums text-ink-strong">{fmtRp(r.gmv)}</td>
                <td className={`py-2.5 px-3 text-right tabular-nums ${growthCls(r.growthGmv)}`}>{pct(r.growthGmv)}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{fmtNum(r.orders)}</td>
                <td className={`py-2.5 px-3 text-right tabular-nums ${growthCls(r.growthOrders)}`}>{pct(r.growthOrders)}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{fmtRp(r.aov)}</td>
                <td className="py-2.5 px-3 text-right tabular-nums">{fmtRp(r.gmvPerDay)}</td>
                <td className={`py-2.5 px-3 text-right tabular-nums font-semibold ${growthCls(r.vsMedian)}`}>{pct(r.vsMedian)}</td>
                <td className="py-2.5 pl-3">
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${MONTH_STATUS[r.status].cls}`}>{MONTH_STATUS[r.status].label}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </TableScroll>
      </div>
    </div>
  )
}

const ABC_CLS = { A:'text-green-400 bg-green-500/10', B: 'text-yellow-400 bg-yellow-500/10', C: 'text-ink-faint bg-fill/8' }

function Produk({ stats }) {
  const top = stats.products.slice(0, 15)
  const bottom = [...stats.products].filter(p => p.gmv > 0).reverse().slice(0, 8)
  const pareto = stats.products.slice(0, 12).map(p => ({ name: p.name.length > 14 ? p.name.slice(0, 13) + '…' : p.name, full: p.name, gmv: Math.round(p.gmv), cum: Math.round(p.cum * 10) / 10 }))
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard icon={Package} label="Total Produk" value={fmtNum(stats.products.length)} />
        <KpiCard icon={Trophy} label="Top 20% Produk" value={fmtNum(stats.top20Count)} sub={`menyumbang ${fmtPersen(stats.top20Share, 0)} revenue`} />
        <KpiCard icon={Award} label="Produk Kelas A" value={fmtNum(stats.products.filter(p => p.abc === 'A').length)} sub="≤80% revenue kumulatif" />
      </div>

      <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
        <h2 className="text-sm font-semibold text-ink-strong mb-3">Pareto / ABC (Top 12)</h2>
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={pareto} margin={{ left: 5, right: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID} />
            <XAxis dataKey="name" tick={{ fontSize: 11, fill: CHART_AXIS }} interval={0} angle={-30} textAnchor="end" height={64} />
            <YAxis yAxisId="l" tickFormatter={fmtRpShort} tick={{ fontSize: 11, fill: CHART_AXIS }} width={78} label={axisLabel('GMV')} />
            <YAxis yAxisId="r" orientation="right" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11, fill: CHART_AXIS }} label={axisLabel('Kumulatif', 'right')} />
            {/* Nama seri & nilai terformat (dulu "gmv"/"cum" mentah). */}
            <Tooltip
              formatter={(v, _n, item) => item?.dataKey === 'cum' ? [fmtPersen(v), 'Kumulatif'] : [fmtRp(v), 'GMV']}
              labelFormatter={(_l, items) => items?.[0]?.payload?.full ?? _l}
              contentStyle={CHART_TOOLTIP} />
            <Bar yAxisId="l" dataKey="gmv" name="GMV" fill="#3b82f6" radius={[4, 4, 0, 0]} />
            {/* Garis kumulatif ungu — oranye dipakai sebagai warna Shopee. */}
            <Line yAxisId="r" dataKey="cum" name="Kumulatif" stroke="#8b5cf6" strokeWidth={2} dot={{ r: 3 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <RankTable title="Top Produk" rows={top} showAbc />
      <RankTable title="Produk Penjualan Terendah (Slow Moving)" rows={bottom} />
    </div>
  )
}

function RankTable({ title, rows, showAbc }) {
  const pg = usePaged(rows)
  return (
    <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
      <h2 className="text-sm font-semibold text-ink-strong mb-3">{title}</h2>
      <TableScroll stickyFirst>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-ink-faint border-b border-line/8">
            <th className="py-2 pr-3 font-medium">Produk</th>
            <th className="py-2 px-3 font-medium text-right">Pesanan</th>
            <th className="py-2 px-3 font-medium text-right">Unit</th>
            <th className="py-2 px-3 font-medium text-right">GMV</th>
            <th className="py-2 pl-3 font-medium text-right">Kontribusi</th>
            {showAbc && <th className="py-2 pl-3 font-medium text-right">ABC</th>}
          </tr>
        </thead>
        <tbody>
          {pg.paged.map((p, i) => (
            <tr key={i} className="border-b border-line/5">
              <td className="py-2.5 pr-3 text-ink truncate max-w-[220px]" title={p.name}>{p.name}</td>
              <td className="py-2.5 px-3 text-right num">{fmtNum(p.orders)}</td>
              <td className="py-2.5 px-3 text-right num">{fmtNum(p.units)}</td>
              <td className="py-2.5 px-3 text-right num text-ink-strong">{fmtRp(p.gmv)}</td>
              <td className="py-2.5 pl-3 text-right num text-blue-400 font-semibold">{fmtPersen(p.share)}</td>
              {showAbc && <td className="py-2.5 pl-3 text-right"><span className={`text-2xs font-bold px-1.5 py-0.5 rounded ${ABC_CLS[p.abc]}`}>{p.abc}</span></td>}
            </tr>
          ))}
        </tbody>
      </table>
      </TableScroll>
      <Pager {...pg} unit="produk" />
    </div>
  )
}

function Kategori({ stats }) {
  const cats = stats.categories
  if (!stats.flags.hasCategory || !cats.length) {
    return (
      <EmptyTab icon={Tags} title="Belum ada data kategori">
        File pesanan yang diimport tidak punya kolom kategori produk (umumnya ekspor Shopee).
        Import ekspor yang menyertakan kategori — mis. pesanan TikTok — untuk melihat kontribusi per kategori.
      </EmptyTab>
    )
  }
  const donut = cats.slice(0, 8).map(c => ({ name: c.name, value: Math.round(c.gmv) }))
  const total = cats.reduce((sum, c) => sum + (c.gmv || 0), 0)
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <KpiCard icon={Tags} label="Total Kategori" value={fmtNum(cats.length)} />
        <KpiCard icon={Trophy} label="Kategori Teratas" value={cats[0]?.name || '—'} sub={cats[0] ? `${fmtPersen(cats[0].share, 0)} GMV` : ''} />
      </div>
      <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
        <h2 className="text-sm font-semibold text-ink-strong">Kontribusi GMV per Kategori (Top 8)</h2>
        <p className="text-xs text-ink-faint mt-0.5 mb-3">Total kategori <span className="num font-semibold text-ink">{fmtRp(total)}</span></p>
        <ResponsiveContainer width="100%" height={240}>
          <PieChart>
            <Pie data={donut} dataKey="value" nameKey="name" innerRadius={55} outerRadius={88} paddingAngle={2}>
              {donut.map((d, i) => <Cell key={d.name} fill={PAL[i % PAL.length]} />)}
            </Pie>
            <Tooltip formatter={v => fmtRp(v)} contentStyle={CHART_TOOLTIP} />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <RankTable title="Semua Kategori" rows={cats} />
      <p className="text-2xs text-ink-faint">* Kontribusi dihitung terhadap total GMV. Pesanan tanpa kategori (mis. sebagian Shopee) tidak masuk hitungan kategori.</p>
    </div>
  )
}

function Waktu({ stats }) {
  const { time, top5Hours } = stats
  const days = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
  const maxHourOrders = top5Hours[0]?.orders || 1
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <KpiCard icon={CalendarRange} label="Hari Terlaris" value={time.bestDay?.day || '—'} sub={time.bestDay ? `${fmtRp(time.bestDay.gmv)} · ${fmtNum(time.bestDay.orders)} pesanan` : ''} />
        <KpiCard icon={Clock} label="Jam Puncak" value={time.bestHour ? `${String(time.bestHour.hour).padStart(2, '0')}:00` : '—'} sub={time.bestHour ? `${fmtRp(time.bestHour.gmv)} · ${fmtNum(time.bestHour.orders)} pesanan` : ''} />
      </div>

      {/* Top 5 Hari + Top 5 Jam — 2 kolom */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Top 5 Hari Terlaris — kiri */}
        {(() => {
          const top5Days = [...time.byDay]
            .filter(d => d.orders > 0)
            .sort((a, b) => b.orders - a.orders)
            .slice(0, 5)
          const maxDayOrders = top5Days[0]?.orders || 1
          const totalDayOrders = time.byDay.reduce((s, d) => s + d.orders, 0)
          return (
            <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
              <h2 className="text-sm font-semibold text-ink-strong mb-4">Top 5 Hari Terlaris</h2>
              <div className="space-y-3">
                {top5Days.map((d, i) => {
                  const pct = totalDayOrders ? (d.orders / totalDayOrders) * 100 : 0
                  return (
                    <div key={d.day} className="flex items-center gap-3">
                      <span className="text-2xs font-bold text-ink-faint w-4 text-right">{i + 1}</span>
                      <span className="text-sm font-semibold text-ink-strong w-12">{d.day}</span>
                      <div className="flex-1 bg-fill/8 rounded-full h-5 overflow-hidden">
                        <div className="h-full rounded-full bg-indigo-500 flex items-center justify-end pr-2"
                          style={{ width: `${(d.orders / maxDayOrders) * 100}%` }}>
                          <span className="text-2xs font-bold text-white num">{fmtPersen(pct, 0)}</span>
                        </div>
                      </div>
                      <span className="text-xs text-ink-faint num w-18 text-right whitespace-nowrap">{fmtNum(d.orders)} pesanan</span>
                    </div>
                  )
                })}
              </div>
              <div className="grid grid-cols-5 gap-1 mt-4 pt-4 border-t border-line/8">
                {top5Days.map(d => {
                  const pct = totalDayOrders ? (d.orders / totalDayOrders) * 100 : 0
                  return (
                    <div key={d.day} className="text-center">
                      <p className="text-2xs font-bold text-ink-strong">{d.day}</p>
                      <p className="text-2xs text-indigo-400 font-semibold num">{fmtPersen(pct, 0)}</p>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })()}

        {/* Top 5 Jam Terbaik — kanan */}
        <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
          <h2 className="text-sm font-semibold text-ink-strong mb-4">Top 5 Jam Terbaik</h2>
          <div className="space-y-3">
            {top5Hours.map((h, i) => (
              <div key={h.hour} className="flex items-center gap-3">
                <span className="text-2xs font-bold text-ink-faint w-4 text-right">{i + 1}</span>
                <span className="text-sm font-semibold text-ink-strong w-12">{h.label}</span>
                <div className="flex-1 bg-fill/8 rounded-full h-5 overflow-hidden">
                  <div className="h-full rounded-full bg-blue-500 flex items-center justify-end pr-2"
                    style={{ width: `${(h.orders / maxHourOrders) * 100}%` }}>
                    <span className="text-2xs font-bold text-white num">{fmtPersen(h.pct, 0)}</span>
                  </div>
                </div>
                <span className="text-xs text-ink-faint num w-18 text-right whitespace-nowrap">{fmtNum(h.orders)} pesanan</span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-5 gap-1 mt-4 pt-4 border-t border-line/8">
            {top5Hours.map(h => (
              <div key={h.hour} className="text-center">
                <p className="text-2xs font-bold text-ink-strong">{h.label}</p>
                <p className="text-2xs text-blue-400 font-semibold num">{fmtPersen(h.pct, 0)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
        <h2 className="text-sm font-semibold text-ink-strong mb-3">GMV per Jam</h2>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={time.byHour} margin={{ left: 5, right: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID} />
            <XAxis dataKey="hour" tick={{ fontSize: 11, fill: CHART_AXIS }} interval={1} />
            <YAxis tickFormatter={fmtRpShort} tick={{ fontSize: 11, fill: CHART_AXIS }} />
            <Tooltip formatter={v => fmtRp(v)} labelFormatter={h => `Jam ${h}:00`} contentStyle={CHART_TOOLTIP} />
            <Bar dataKey="gmv" fill="#3b82f6" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
        <h2 className="text-sm font-semibold text-ink-strong mb-3">Heatmap Hari × Jam (intensitas GMV)</h2>
        <TableScroll>
        <div className="min-w-[640px]">
          <div className="flex gap-0.5 mb-0.5 pl-9">
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="flex-1 text-center text-2xs text-ink-faint">{h % 3 === 0 ? h : ''}</div>
            ))}
          </div>
          {days.map((dn, di) => (
            <div key={di} className="flex gap-0.5 mb-0.5 items-center">
              <div className="w-8 text-2xs text-ink-faint text-right pr-1">{dn}</div>
              {Array.from({ length: 24 }, (_, h) => {
                const v = time.heat[`${di}-${h}`] || 0
                const o = time.heatMax ? v / time.heatMax : 0
                return <div key={h} className="flex-1 aspect-square rounded-sm" title={`${dn} ${h}:00 — ${fmtRp(v)}`}
                  style={{ background: o === 0 ? 'rgb(var(--c-fill) / 0.05)' : `rgba(59,130,246,${0.12 + o * 0.88})` }} />
              })}
            </div>
          ))}
        </div>
        </TableScroll>
      </div>
    </div>
  )
}

function Lokasi({ stats, mp, lsf }) {
  const prov = stats.provinces.slice(0, 12)
  const cities = stats.cities.slice(0, 12)
  // LSF khusus TikTok — angka selalu dari order TikTok saja. Tampil hanya saat
  // filter Semua atau TikTok; sembunyikan untuk Shopee & Tokopedia.
  const showLSF = lsf?.hasData && (mp === 'all' || mp === 'TikTok')
  if (!prov.length && !cities.length && !showLSF) {
    return (
      <EmptyTab icon={MapPin} title="Belum ada data lokasi">
        File pesanan yang diimport tidak menyertakan provinsi/kota pembeli. Ekspor ulang pesanan dengan kolom alamat untuk melihat sebaran wilayah.
      </EmptyTab>
    )
  }
  return (
    <div className="space-y-3">
      {showLSF && <LogisticsCard lsf={lsf} />}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <KpiCard icon={MapPin} label="Provinsi Teratas" value={stats.provinces[0]?.name || '—'} sub={stats.provinces[0] ? `${fmtPersen(stats.provinces[0].share, 0)} GMV` : ''} />
        <KpiCard icon={MapPin} label="Kota Teratas" value={stats.cities[0]?.name || '—'} sub={stats.cities[0] ? `${fmtPersen(stats.cities[0].share, 0)} GMV` : ''} />
      </div>
      <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
        <h2 className="text-sm font-semibold text-ink-strong mb-3">Top Provinsi (GMV)</h2>
        <ResponsiveContainer width="100%" height={Math.max(160, prov.length * 26)}>
          <BarChart data={prov} layout="vertical" margin={{ left: 10 }}>
            <XAxis type="number" tickFormatter={fmtRpShort} tick={{ fontSize: 11, fill: CHART_AXIS }} />
            <YAxis type="category" dataKey="name" width={160} tick={{ fontSize: 11, fill: CHART_AXIS }} />
            <Tooltip formatter={v => fmtRp(v)} contentStyle={CHART_TOOLTIP} />
            <Bar dataKey="gmv" fill="#3b82f6" radius={[0, 5, 5, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <GeoTable title="Ranking Provinsi" rows={prov} />
        <GeoTable title="Ranking Kota/Kabupaten" rows={cities} />
      </div>
    </div>
  )
}

function LogisticsCard({ lsf }) {
  const { blended, dominant, uplift, zones } = lsf
  return (
    <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
      <div className="flex items-center gap-2 mb-1">
        <Truck className="w-4 h-4 text-blue-400" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-ink-strong">Estimasi Biaya Logistik</h2>
        <span className="text-2xs font-semibold text-tiktok bg-tiktok/10 border border-tiktok/20 rounded-full px-1.5 py-0.5">TikTok LSF</span>
        <span
          tabIndex={0}
          role="img"
          aria-label="Estimasi Biaya Layanan Logistik (LSF) TikTok berbasis tarif Standard ≤1kg dari Jawa. Khusus TikTok Shop — tidak berlaku di Shopee. Order berbobot >1kg atau layanan lain bisa berbeda."
          title="Estimasi Biaya Layanan Logistik (LSF) TikTok berbasis tarif Standard ≤1kg dari Jawa. Khusus TikTok Shop — tidak berlaku di Shopee. Order berbobot >1kg atau layanan lain bisa berbeda."
          className="text-2xs leading-none text-ink-faint border border-line/20 rounded-full w-4 h-4 flex items-center justify-center cursor-help">?</span>
      </div>
      <p className="text-xs text-ink-muted mb-4">
        Zona dominan <span className="font-semibold text-ink">{dominant.zone}</span> · {fmtPersen(dominant.share)} pesanan · tarif dasar {fmtRp(dominant.rate)}
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
        <div>
          <p className="text-xs font-semibold tracking-wider uppercase text-ink-muted mb-1">Biaya logistik blended</p>
          <p className="text-4xl font-bold text-blue-400 num">
            {fmtRp(blended)}<span className="text-base font-medium text-ink-faint">/pesanan</span>
          </p>
          <p className="text-xs text-ink-muted mt-2 leading-relaxed">
            Pengiriman ke luar zona dominan menambah <span className="font-semibold text-amber-400">{fmtPersenTanda(uplift)}</span> di atas tarif dasar {fmtRp(dominant.rate)}.
          </p>
        </div>
        <div className="">
          <TableScroll>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-ink-faint border-b border-line/8">
                <th className="py-1.5 pr-3 font-medium">Zona</th>
                <th className="py-1.5 px-3 font-medium text-right">%</th>
                <th className="py-1.5 pl-3 font-medium text-right">Tarif</th>
              </tr>
            </thead>
            <tbody>
              {zones.map(z => (
                <tr key={z.zone} className="border-b border-line/5">
                  <td className="py-1.5 pr-3 text-ink truncate max-w-[150px]">{z.zone}</td>
                  <td className="py-1.5 px-3 text-right num text-blue-400 font-semibold">{fmtPersen(z.share)}</td>
                  <td className="py-1.5 pl-3 text-right num text-ink-strong">{fmtRp(z.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </TableScroll>
        </div>
      </div>
    </div>
  )
}

function GeoTable({ title, rows }) {
  const pg = usePaged(rows)
  return (
    <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
      <h2 className="text-sm font-semibold text-ink-strong mb-3">{title}</h2>
      <TableScroll stickyFirst>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-ink-faint border-b border-line/8">
            <th className="py-2 pr-3 font-medium">Wilayah</th>
            <th className="py-2 px-3 font-medium text-right">Pesanan</th>
            <th className="py-2 px-3 font-medium text-right">GMV</th>
            <th className="py-2 pl-3 font-medium text-right">%</th>
          </tr>
        </thead>
        <tbody>
          {pg.paged.map((p, i) => (
            <tr key={i} className="border-b border-line/5">
              <td className="py-2 pr-3 text-ink truncate max-w-[160px]" title={p.name}>{p.name}</td>
              <td className="py-2 px-3 text-right num">{fmtNum(p.orders)}</td>
              <td className="py-2 px-3 text-right num text-ink-strong">{fmtRpShort(p.gmv)}</td>
              <td className="py-2 pl-3 text-right num text-blue-400 font-semibold">{fmtPersen(p.share)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </TableScroll>
      <Pager {...pg} unit="wilayah" />
    </div>
  )
}

const PAL = ['#3b82f6', '#f97316', '#22c55e', '#eab308', '#8b5cf6', '#ec4899', '#14b8a6', '#6b7280']

function Transaksi({ stats, vouchers = [] }) {
  const { payments, dekade, promo } = stats
  const totalOrders = stats.overview.orders

  // Cocokkan distribusi nominal voucher seller (dari data pesanan) ke voucher
  // yang dibuat user. Nominal yang cocok diberi nama; sisanya "belum terdaftar".
  const voucherUsage = useMemo(() => (promo.sellerVoucherByAmount || []).map(row => {
    const matched = matchVouchersToAmount(vouchers, row.amount)
    return {
      ...row,
      label: matched.length ? matched.map(v => v.name).join(', ') : `Voucher ${fmtRp(row.amount)}`,
      unregistered: matched.length === 0,
    }
  }), [promo, vouchers])

  return (
    <div className="space-y-3">

      {/* Metode Pembayaran */}
      {payments.length === 0 ? (
        <EmptyTab icon={CreditCard} title="Belum ada data metode pembayaran">
          File pesanan tidak menyertakan kolom metode pembayaran.
        </EmptyTab>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
          <h2 className="text-sm font-semibold text-ink-strong mb-3">Metode Pembayaran</h2>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={payments.map(p => ({ name: p.name, value: p.orders }))}
                dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
                {payments.map((p, i) => <Cell key={p.name} fill={PAL[i % PAL.length]} />)}
              </Pie>
              <Tooltip
                formatter={(v, n) => [`${fmtNum(v)} pesanan`, n]}
                contentStyle={CHART_TOOLTIP} />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
          <h2 className="text-sm font-semibold text-ink-strong mb-4">Ranking Metode Pembayaran</h2>
          <div className="space-y-3">
            {payments.map((p, i) => (
              <div key={p.name} className="flex items-center gap-2.5">
                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: PAL[i % PAL.length] }} />
                <span className="text-sm text-ink flex-1 truncate">{p.name}</span>
                <span className="text-sm font-semibold text-ink-strong num">{fmtNum(p.orders)}</span>
                <span className="text-xs text-ink-faint w-10 text-right num">{fmtPersen(p.share, 0)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      )}

      {/* Performa Rentang Tanggal */}
      <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
        <h2 className="text-sm font-semibold text-ink-strong mb-4">Performa Rentang Tanggal</h2>
        <div className="space-y-3 mb-4">
          {dekade.map(d => (
            <div key={d.range} className="flex items-center gap-3">
              <span className="text-sm font-semibold text-ink-strong w-14">{d.range}</span>
              <div className="flex-1 bg-fill/8 rounded-full h-6 overflow-hidden">
                <div className="h-full rounded-full bg-indigo-500 flex items-center justify-end pr-2.5"
                  style={{ width: `${totalOrders ? (d.orders / totalOrders) * 100 : 0}%`, minWidth: d.orders ? '2.5rem' : 0 }}>
                  {d.orders > 0 && <span className="text-2xs font-bold text-white num">{fmtPersen(d.share, 0)}</span>}
                </div>
              </div>
              <span className="text-xs text-ink-faint num w-24 text-right">{fmtNum(d.orders)} pesanan</span>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-3 pt-4 border-t border-line/8">
          {dekade.map(d => (
            <div key={d.range} className="bg-fill/5 rounded-xl p-3 text-center">
              <p className="text-xs text-ink-faint mb-0.5">Tgl {d.range}</p>
              <p className="text-lg font-bold text-ink-strong num">{fmtNum(d.orders)}</p>
              <p className="text-2xs text-indigo-400 font-semibold num">{fmtPersen(d.share, 0)}</p>
              <p className="text-2xs text-ink-faint mt-0.5 num">{fmtRpShort(d.gmv)}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Penggunaan Promo — tampil hanya jika ada data voucher */}
      {promo.hasData ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Voucher Seller */}
          <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
            <h2 className="text-sm font-semibold text-ink-strong mb-1">Penggunaan Voucher Seller</h2>
            <p className="text-2xs text-ink-faint mb-3">Nominal ditanggung penjual</p>
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie data={[
                  { name: 'Pakai Voucher', value: promo.withVoucherSeller },
                  { name: 'Tanpa Voucher', value: promo.withoutVoucherSeller },
                ]} dataKey="value" nameKey="name" innerRadius={45} outerRadius={72} paddingAngle={2}>
                  <Cell fill="#3b82f6" />
                  <Cell fill={REST_FILL} />
                </Pie>
                <Tooltip formatter={(v, n) => [`${fmtNum(v)} pesanan`, n]}
                  contentStyle={CHART_TOOLTIP} />
              </PieChart>
            </ResponsiveContainer>
            <div className="space-y-2 mt-1">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sm text-ink">
                  <span className="w-2 h-2 rounded-full bg-blue-500" />Pakai Voucher Seller
                </span>
                <div className="text-right">
                  <p className="text-sm font-semibold text-ink-strong num">{fmtNum(promo.withVoucherSeller)} pesanan</p>
                  <p className="text-2xs text-blue-400 num">{fmtPersen(totalOrders ? (promo.withVoucherSeller / totalOrders) * 100 : 0, 0)} dari total</p>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sm text-ink-muted">
                  <span className="w-2 h-2 rounded-full bg-fill/25" />Tanpa Voucher
                </span>
                <p className="text-sm text-ink-muted num">{fmtNum(promo.withoutVoucherSeller)} pesanan</p>
              </div>
              <div className="pt-2 border-t border-line/8 flex justify-between items-center">
                <span className="text-xs text-ink-faint">Total nominal voucher seller</span>
                <span className="text-sm font-bold text-blue-400 num">{fmtRp(promo.totalVoucherSeller)}</span>
              </div>
            </div>

            {/* Breakdown per voucher (cocok via nominal) */}
            {voucherUsage.length > 0 && (
              <div className="mt-4 pt-3 border-t border-line/8">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-ink-muted">Voucher yang Dipakai</p>
                  <span className="text-2xs text-ink-faint">cocok via nominal</span>
                </div>
                <div className="space-y-2">
                  {voucherUsage.slice(0, 6).map(row => {
                    const share = promo.withVoucherSeller ? (row.orders / promo.withVoucherSeller) * 100 : 0
                    return (
                      <div key={row.amount}>
                        <div className="flex items-center justify-between gap-2 text-xs mb-1">
                          <span className={`truncate ${row.unregistered ? 'text-ink-faint' : 'text-ink'}`}
                            title={row.unregistered ? 'Nominal ini belum cocok dengan voucher yang dibuat' : undefined}>
                            {row.label}{row.unregistered && <span className="ml-1 text-2xs">· belum terdaftar</span>}
                          </span>
                          <span className="flex-shrink-0 num text-ink-muted">
                            {fmtNum(row.orders)} ({fmtPersen(share, 0)})
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-fill/10 overflow-hidden">
                          <div className={`h-full rounded-full ${row.unregistered ? 'bg-fill/30' : 'bg-blue-500'}`}
                            style={{ width: `${Math.max(2, share)}%` }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
                {voucherUsage.some(r => r.unregistered) && (
                  <p className="text-2xs text-ink-faint mt-2 leading-relaxed">
                    Nominal "belum terdaftar" = ada di data pesanan tapi belum cocok dengan voucher mana pun yang kamu buat di menu Produk → Voucher.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Voucher Shopee */}
          <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4">
            <h2 className="text-sm font-semibold text-ink-strong mb-1">Voucher Ditanggung Shopee</h2>
            <p className="text-2xs text-ink-faint mb-3">Platform yang menanggung diskon</p>
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie data={[
                  { name: 'Pakai Voucher Shopee', value: promo.withVoucherShopee },
                  { name: 'Tanpa', value: promo.withoutVoucherShopee },
                ]} dataKey="value" nameKey="name" innerRadius={45} outerRadius={72} paddingAngle={2}>
                  <Cell fill={MP_COLOR.Shopee} />
                  <Cell fill={REST_FILL} />
                </Pie>
                <Tooltip formatter={(v, n) => [`${fmtNum(v)} pesanan`, n]}
                  contentStyle={CHART_TOOLTIP} />
              </PieChart>
            </ResponsiveContainer>
            <div className="space-y-2 mt-1">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sm text-ink">
                  <span className="w-2 h-2 rounded-full bg-shopee" aria-hidden="true" />Pakai Voucher Shopee
                </span>
                <div className="text-right">
                  <p className="text-sm font-semibold text-ink-strong num">{fmtNum(promo.withVoucherShopee)} pesanan</p>
                  <p className="text-2xs text-shopee num">{fmtPersen(totalOrders ? (promo.withVoucherShopee / totalOrders) * 100 : 0, 0)} dari total</p>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sm text-ink-muted">
                  <span className="w-2 h-2 rounded-full bg-fill/25" />Tanpa Voucher Shopee
                </span>
                <p className="text-sm text-ink-muted num">{fmtNum(promo.withoutVoucherShopee)} pesanan</p>
              </div>
              <div className="pt-2 border-t border-line/8 flex justify-between items-center">
                <span className="text-xs text-ink-faint">Total nominal voucher Shopee</span>
                <span className="text-sm font-bold text-shopee num">{fmtRp(promo.totalVoucherShopee)}</span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-surface rounded-2xl border border-line/10 shadow-sm p-4 text-center py-8">
          <p className="text-sm text-ink-faint">Data voucher tidak tersedia</p>
          <p className="text-xs text-ink-faint mt-1">Kolom "Voucher Ditanggung Penjual" / "Voucher Ditanggung Shopee" tidak ditemukan di file ini</p>
        </div>
      )}
    </div>
  )
}
