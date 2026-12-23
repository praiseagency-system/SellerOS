import { TableScroll, usePaged, Pager } from './ui/DataTable'
import { useMemo, useState } from 'react'
import { TrendingUp, TrendingDown, Minus, Sparkles, ArrowRight } from 'lucide-react'
import { QUADRANT_CONFIG, fmtNum } from '../utils/quadrantUtils'
import { movementSummary } from '../utils/compareData'
import { fmtDesimal, fmtRpRingkas, MINUS, KOSONG } from '../utils/format'

// Warna pergerakan TERPISAH dari warna kuadran (audit UI 2026-12-20): dulu
// "Naik" = hijau Q1, "Turun" = merah Q4, "Baru" = cyan Q2 — satu baris bisa
// berisi dua merah yang artinya berbeda. Kini pergerakan = ikon + label +
// token naik/turun (Baru = violet), dan chip kuadran netral (titik warna + nama).
const MOVE_CONFIG = {
  up:   { label: 'Naik Kuadran',  cls: 'text-up',         tone: 'tone-green',  ring: 'rgb(34 197 94)',   icon: TrendingUp },
  down: { label: 'Turun Kuadran', cls: 'text-down',       tone: 'tone-red',    ring: 'rgb(239 68 68)',   icon: TrendingDown },
  same: { label: 'Tetap',         cls: 'text-ink-muted',  tone: 'tone-muted',  ring: 'rgb(148 163 184)', icon: Minus },
  new:  { label: 'Produk Baru',   cls: 'text-violet-400', tone: 'tone-violet', ring: 'rgb(139 92 246)',  icon: Sparkles },
}

const pct = (v, d = 2) => (v == null ? KOSONG : `${fmtDesimal(v, d)}%`)

// Delta bertanda dengan panah (▲▼ + teks untuk pembaca layar), minus "−".
// suffix "pp" untuk selisih dua persentase (CR, CTR): itu poin persen, bukan
// persen perubahan.
function DeltaCell({ value, suffix = '%', decimals = 1, invert = false }) {
  if (value === null || value === undefined) return <span className="text-ink-faint">{KOSONG}</span>
  const positive = invert ? value < 0 : value > 0
  const negative = invert ? value > 0 : value < 0
  const arrow = value > 0 ? '▲' : value < 0 ? '▼' : ''
  return (
    <span className={`font-medium num whitespace-nowrap ${positive ? 'text-up' : negative ? 'text-down' : 'text-ink-muted'}`}>
      {arrow && <span aria-hidden="true" className="text-[0.75em] mr-0.5">{arrow}</span>}
      {value > 0 ? '+' : value < 0 ? MINUS : ''}
      {fmtDesimal(Math.abs(value), decimals)}{suffix}
    </span>
  )
}

function QuadrantChip({ q }) {
  const cfg = QUADRANT_CONFIG[q]
  if (!cfg) return <span className="text-xs text-ink-faint">{KOSONG}</span>
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium px-1.5 py-0.5 rounded-md border border-line/10 text-ink whitespace-nowrap" title={cfg.desc}>
      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: cfg.color }} aria-hidden="true" />
      Q{q} · {cfg.short}
    </span>
  )
}

function QuadrantFlow({ prev, curr }) {
  if (!prev || prev === curr) return <QuadrantChip q={curr} />
  return (
    <div className="flex items-center gap-1 flex-wrap">
      <QuadrantChip q={prev} />
      <ArrowRight className="w-3 h-3 text-ink-muted" aria-label="menjadi" />
      <QuadrantChip q={curr} />
    </div>
  )
}

export default function MovementView({ products }) {
  const [filter, setFilter] = useState('all') // all | up | down | same | new

  const summary = useMemo(() => movementSummary(products), [products])

  const sorted = useMemo(() => {
    const order = { up: 0, new: 1, same: 2, down: 3 }
    const list = filter === 'all' ? products : products.filter(p => p.quadrant_moved === filter)
    return [...list].sort((a, b) => {
      if (order[a.quadrant_moved] !== order[b.quadrant_moved])
        return order[a.quadrant_moved] - order[b.quadrant_moved]
      // Within same movement type, sort by delta pengunjung desc
      return (b.delta_pengunjung ?? -Infinity) - (a.delta_pengunjung ?? -Infinity)
    })
  }, [products, filter])

  const pg = usePaged(sorted)
  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {['up', 'down', 'same', 'new'].map(type => {
          const cfg = MOVE_CONFIG[type]
          const Icon = cfg.icon
          const active = filter === type
          return (
            <button key={type} type="button" onClick={() => setFilter(filter === type ? 'all' : type)}
              aria-pressed={active}
              className={`
                text-left rounded-2xl border p-4 transition-[border-color,box-shadow] bg-surface
                ${active ? 'ring-2' : 'border-line/10 hover:border-line/20'}
              `}
              // ringColor bukan properti CSS (diabaikan diam-diam) — ring
              // Tailwind membaca variabel --tw-ring-color.
              style={active ? { '--tw-ring-color': cfg.ring, borderColor: cfg.ring } : {}}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${cfg.tone}`}>
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="text-2xl font-bold text-ink-strong num">{summary[type] ?? 0}</span>
              </div>
              <p className="text-xs font-medium text-ink-muted">{cfg.label}</p>
            </button>
          )
        })}
      </div>

      {/* Table */}
      <div className="bg-surface rounded-2xl border border-line/10 overflow-hidden">
        <div className="px-5 py-3 border-b border-line/10 flex items-center gap-3">
          <h3 className="font-semibold text-ink-strong text-sm">Detail Perubahan</h3>
          <span className="text-xs text-ink-muted num" aria-live="polite">{sorted.length} produk</span>
          {filter !== 'all' && (
            <button type="button" onClick={() => setFilter('all')}
              className="text-xs text-ink-muted hover:text-ink ml-auto">
              <span aria-hidden="true">×</span> Reset filter
            </button>
          )}
        </div>

        <div className="">
          <TableScroll stickyFirst>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line/10">
                <th className="px-4 py-2 text-left text-xs font-medium text-ink-muted min-w-48">Produk</th>
                <th className="px-4 py-2 text-left text-xs font-medium text-ink-muted whitespace-nowrap">Pergerakan</th>
                {/* Urutan baca kiri→kanan: Lalu → Ini → Δ (dulu Δ duluan). */}
                <th className="px-4 py-2 text-right text-xs font-medium text-ink-muted whitespace-nowrap">Traffic Lalu</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-ink-muted whitespace-nowrap">Traffic Ini</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-ink-muted whitespace-nowrap">Δ Traffic</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-ink-muted whitespace-nowrap">CTR Lalu</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-ink-muted whitespace-nowrap">CTR Ini</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-ink-muted whitespace-nowrap" title="Selisih poin persen (pp)">Δ CTR</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-ink-muted whitespace-nowrap">CR Lalu</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-ink-muted whitespace-nowrap">CR Ini</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-ink-muted whitespace-nowrap" title="Selisih poin persen (pp)">Δ CR</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-ink-muted whitespace-nowrap">Δ ROAS</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-ink-muted whitespace-nowrap">Penjualan Ini</th>
                <th className="px-4 py-2 text-right text-xs font-medium text-ink-muted whitespace-nowrap">Δ Penjualan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/5">
              {pg.paged.map(p => {
                const moveCfg = MOVE_CONFIG[p.quadrant_moved] || MOVE_CONFIG.same
                const MoveIcon = moveCfg.icon
                return (
                  <tr key={p.kode_produk} className="hover:bg-fill/5 transition-colors">
                    <td className="px-4 py-3">
                      <p className="text-xs font-medium text-ink line-clamp-2 max-w-xs" title={p.nama_produk}>{p.nama_produk}</p>
                      <p className="text-xs text-ink-muted mt-0.5">{p.kode_produk}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full w-fit whitespace-nowrap ${moveCfg.tone}`}>
                          <MoveIcon className="w-3 h-3" aria-hidden="true" />
                          {moveCfg.label}
                        </span>
                        <QuadrantFlow prev={p.prev_quadrant} curr={p.quadrant} />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-ink-muted num">
                      {p.prev_pengunjung != null ? fmtNum(p.prev_pengunjung) : KOSONG}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-ink num font-medium">
                      {p.pengunjung != null ? fmtNum(p.pengunjung) : KOSONG}
                    </td>
                    <td className="px-4 py-3 text-right text-xs">
                      <DeltaCell value={p.delta_pengunjung} suffix="%" />
                    </td>
                    {/* CTR — hanya terisi untuk import TikTok; '—' untuk Shopee & data lama */}
                    <td className="px-4 py-3 text-right text-xs text-ink-muted num">
                      {pct(p.prev_ctr)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-ink num font-medium"
                      title={p.ctr_derived ? 'dihitung dari Klik Unik ÷ Tayangan (bukan kolom CTR resmi)' : undefined}>
                      {p.ctr != null ? `${pct(p.ctr)}${p.ctr_derived ? '*' : ''}` : KOSONG}
                    </td>
                    <td className="px-4 py-3 text-right text-xs">
                      <DeltaCell value={p.delta_ctr} suffix=" pp" decimals={2} />
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-ink-muted num">
                      {pct(p.prev_conversion_rate)}
                    </td>
                    {/* CR diwarnai relatif ke ambang CR kuadran yang sudah
                        dihitung (Q1/Q2 = di atas ambang), bukan ≥2%/≥1% tetap. */}
                    <td className={`px-4 py-3 text-right text-xs font-semibold num ${
                      p.conversion_rate == null ? 'text-ink-faint'
                        : (p.quadrant === 1 || p.quadrant === 2) ? 'text-success' : 'text-danger'}`}
                      title={p.conversion_rate == null ? undefined
                        : (p.quadrant === 1 || p.quadrant === 2) ? 'Di atas ambang CR kuadran' : 'Di bawah ambang CR kuadran'}>
                      {pct(p.conversion_rate)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs">
                      <DeltaCell value={p.delta_conversion} suffix=" pp" decimals={2} />
                    </td>
                    <td className="px-4 py-3 text-right text-xs">
                      <DeltaCell value={p.delta_roas} suffix="×" decimals={2} />
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-ink num">
                      {fmtRpRingkas(p.total_penjualan)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs">
                      <DeltaCell value={p.delta_penjualan} suffix="%" />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          </TableScroll>
          <div className="px-4">
            <Pager {...pg} unit="produk" />
          </div>

          {sorted.some(p => p.ctr_derived) && (
            <p className="px-4 py-2 text-xs text-ink-muted border-t border-line/5">
              * CTR dihitung dari Klik Unik ÷ Tayangan (file "Kartu Produk" tak punya kolom CTR resmi) — jangan dibandingkan mentah dengan CTR dari file "Daftar Produk".
            </p>
          )}

          {sorted.length === 0 && (
            <div className="text-center py-12 text-ink-muted text-sm">
              Tidak ada produk dengan status ini
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
