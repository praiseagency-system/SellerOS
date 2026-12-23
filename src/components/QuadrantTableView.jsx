import { useMemo } from 'react'
import { TableScroll, usePaged, Pager } from './ui/DataTable'
import { TrendingUp, TrendingDown, Minus, Sparkles } from 'lucide-react'
import { QUADRANT_CONFIG, fmtNum } from '../utils/quadrantUtils'
import { fmtDesimal, fmtRoas, fmtRpRingkas, KOSONG } from '../utils/format'
import PlatformTag from './PlatformTag'
import { METRIC_TOOLTIP } from '../utils/metricLabels'

// Warna pergerakan = warna naik/turun (token up/down), "Baru" violet — sengaja
// bukan warna kuadran supaya ikon ini tak terbaca sebagai kuadran.
const MOVE_ICON = {
  up:   { Icon: TrendingUp,   cls: 'text-up',         title: 'Naik kuadran' },
  down: { Icon: TrendingDown, cls: 'text-down',       title: 'Turun kuadran' },
  same: { Icon: Minus,        cls: 'text-ink-muted',  title: 'Tetap' },
  new:  { Icon: Sparkles,     cls: 'text-violet-400', title: 'Produk baru' },
}
const pct = (v) => (v == null ? KOSONG : `${fmtDesimal(v, 2)}%`)

function MoveBadge({ moved, prevQ }) {
  if (!moved) return null
  const { Icon, cls, title } = MOVE_ICON[moved] || MOVE_ICON.same
  return (
    <span className="inline-flex items-center gap-0.5 flex-shrink-0" title={`${title}${prevQ ? ` (dari Q${prevQ})` : ''}`}>
      <Icon className={`w-3 h-3 ${cls}`} aria-hidden="true" />
      <span className="sr-only">{title}{prevQ ? ` dari Q${prevQ}` : ''}</span>
      {prevQ && moved !== 'same' && moved !== 'new' && (
        <span className={`text-xs font-bold ${cls}`} aria-hidden="true">Q{prevQ}</span>
      )}
    </span>
  )
}

function QuadrantTable({ quadrant, products, isCompare, trafficLabel = 'Pengunjung' }) {
  const cfg = QUADRANT_CONFIG[quadrant]
  const sorted = useMemo(
    () => [...products].sort((a, b) => (b.pengunjung ?? 0) - (a.pengunjung ?? 0)),
    [products]
  )
  const pg = usePaged(sorted)

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header: latar tipis + teks berwarna (q-tone, ≥4,5:1). Dulu teks putih
          di latar -500 (cyan 2,43:1). Nama terbaca + arti kuadran (desc). */}
      {/* Baris atas peta (Q3 kiri, Q1 kanan) memberi ruang di sisi tengah untuk
          label sumbu "Traffic" yang melayang di tengah atas (≥lg). */}
      <div className={`flex items-start gap-2 px-3 py-2 ${cfg.tone} flex-shrink-0 ${
        quadrant === 3 ? 'lg:pr-16' : quadrant === 1 ? 'lg:pl-16' : ''}`}>
        <div className="min-w-0 flex-1">
          <h3 className="text-xs font-bold leading-tight">
            Q{quadrant} · {cfg.short}
            <span className="ml-1.5 text-2xs font-semibold uppercase tracking-wide">{cfg.label}</span>
          </h3>
          <p className="text-2xs text-ink-muted leading-snug mt-0.5 truncate" title={cfg.desc}>{cfg.desc}</p>
        </div>
        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-surface/70 num flex-shrink-0" aria-label={`${products.length} produk`}>
          {products.length}
        </span>
      </div>

      {/* Table */}
      <div className="overflow-auto flex-1 text-xs">
        <TableScroll stickyFirst>
        <table className="w-full border-collapse">
          <thead className="sticky top-0 bg-surface2 z-10">
            <tr>
              <th className="px-2 py-1.5 text-left text-ink-faint font-medium border-b border-line/5 w-6">#</th>
              <th className="px-2 py-1.5 text-left text-ink-faint font-medium border-b border-line/5 min-w-32">Nama</th>
              <th title={METRIC_TOOLTIP.qualifiedTraffic} className="px-2 py-1.5 text-right text-ink-faint font-medium border-b border-line/5 whitespace-nowrap cursor-help">{trafficLabel}</th>
              <th title={METRIC_TOOLTIP.uniqueCtr} className="px-2 py-1.5 text-right text-ink-faint font-medium border-b border-line/5 cursor-help">CTR Unik</th>
              <th title={METRIC_TOOLTIP.atcRate} className="px-2 py-1.5 text-right text-ink-faint font-medium border-b border-line/5 cursor-help">Rasio ATC</th>
              <th title={METRIC_TOOLTIP.conversionRate} className="px-2 py-1.5 text-right text-ink-faint font-medium border-b border-line/5 cursor-help">Rasio Konversi</th>
              <th className="px-2 py-1.5 text-right text-ink-faint font-medium border-b border-line/5">ROAS</th>
              <th title={METRIC_TOOLTIP.gmv} className="px-2 py-1.5 text-right text-ink-faint font-medium border-b border-line/5 cursor-help">GMV</th>
              <th title={METRIC_TOOLTIP.orders} className="px-2 py-1.5 text-right text-ink-faint font-medium border-b border-line/5 whitespace-nowrap cursor-help">Pesanan</th>
              <th className="px-2 py-1.5 text-right text-ink-faint font-medium border-b border-line/5">Stok</th>
            </tr>
          </thead>
          <tbody>
            {/* Nomor urut global: halaman 2 mulai dari 21, bukan 1 lagi. */}
            {pg.paged.map((p, i) => (
              <tr key={p.kode_produk} className="border-b border-line/5 hover:bg-fill/3 transition-colors">
                <td className="px-2 py-1.5 text-ink-faint num">{pg.from + i}</td>
                <td className="px-2 py-1.5">
                  <div className="flex items-center gap-1 min-w-0">
                    {isCompare && <MoveBadge moved={p.quadrant_moved} prevQ={p.prev_quadrant} />}
                    <span className="text-ink font-medium line-clamp-1 min-w-0" title={p.nama_produk}>
                      {p.nama_produk}
                    </span>
                    <span className="flex-shrink-0"><PlatformTag product={p} /></span>
                  </div>
                </td>
                <td className="px-2 py-1.5 text-right text-ink num">
                  {p.pengunjung == null ? KOSONG : fmtNum(p.pengunjung)}
                </td>
                {/* CTR — hanya ada di import TikTok, '-' untuk Shopee & data lama */}
                <td className="px-2 py-1.5 text-right text-ink-muted num"
                  title={p.ctr_derived ? 'dihitung dari Klik Unik ÷ Tayangan (bukan kolom CTR resmi)' : undefined}>
                  {p.ctr != null ? `${pct(p.ctr)}${p.ctr_derived ? '*' : ''}` : KOSONG}
                </td>
                <td className="px-2 py-1.5 text-right text-ink-muted num">
                  {pct(p.atc_rate)}
                </td>
                {/* CR tidak diwarnai ambang tetap (≥2% hijau): semua produk di
                    tabel ini sudah berada di sisi yang sama dari ambang CR
                    kuadran (benchmark yang dihitung), jadi warnanya diwakili
                    header kuadran. */}
                <td className="px-2 py-1.5 text-right font-semibold text-ink num">
                  {pct(p.conversion_rate)}
                </td>
                <td className="px-2 py-1.5 text-right text-ink-muted num">
                  {fmtRoas(p.roas)}
                </td>
                <td className="px-2 py-1.5 text-right text-ink-muted num" title={p.total_penjualan != null ? `Rp ${fmtNum(p.total_penjualan)}` : undefined}>
                  {fmtRpRingkas(p.total_penjualan)}
                </td>
                <td className="px-2 py-1.5 text-right text-ink-muted num">
                  {p.pesanan == null ? KOSONG : fmtNum(p.pesanan)}
                </td>
                <td className="px-2 py-1.5 text-right num">
                  {p.stok !== null && p.stok !== undefined
                    ? <span className={p.stok === 0 ? 'text-danger font-medium' : 'text-ink-muted'}>{fmtNum(p.stok)}</span>
                    : <span className="text-ink-faint">{KOSONG}</span>
                  }
                </td>
              </tr>
            ))}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={10} className="px-3 py-6 text-center text-ink-muted">
                  Tidak ada produk
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </TableScroll>
        <Pager {...pg} unit="produk" />
      </div>
    </div>
  )
}

export default function QuadrantTableView({ products, isCompare, trafficLabel = 'Pengunjung' }) {
  const byQuadrant = useMemo(() => {
    const groups = { 1: [], 2: [], 3: [], 4: [] }
    products.forEach(p => groups[p.quadrant]?.push(p))
    return groups
  }, [products])

  return (
    // ≥lg: peta 2×2 setinggi layar. Di bawahnya satu kolom berurutan Q1→Q4
    // dengan tinggi mengikuti isi (dulu 2 kolom sempit + tinggi tetap di HP).
    <div className="relative bg-surface rounded-2xl border border-line/5 overflow-hidden lg:h-[calc(100vh-260px)] lg:min-h-[500px]">
      {/* Axis labels — hanya bermakna di tata letak 2×2 */}
      <div className="hidden lg:block absolute top-0 left-1/2 -translate-x-1/2 z-20 pointer-events-none" aria-hidden="true">
        <div className="bg-surface border border-line/10 rounded-b-lg px-4 py-0.5 text-xs font-bold text-ink-muted tracking-widest uppercase shadow-sm">
          Traffic
        </div>
      </div>
      <div className="hidden lg:block absolute right-0 top-1/2 -translate-y-1/2 z-20 pointer-events-none" aria-hidden="true">
        <div className="bg-surface border border-line/10 rounded-l-lg px-1 py-3 text-xs font-bold text-ink-muted tracking-widest uppercase shadow-sm" style={{ writingMode: 'vertical-rl' }}>
          Conversion
        </div>
      </div>

      {/* 2x2 Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 lg:h-full">
        {/* Top-left: Q3 High Traffic Low Conversion */}
        <div className="order-3 lg:order-none border-b lg:border-r border-line/5 overflow-hidden">
          <QuadrantTable quadrant={3} products={byQuadrant[3]} isCompare={isCompare} trafficLabel={trafficLabel} />
        </div>
        {/* Top-right: Q1 High Traffic High Conversion */}
        <div className="order-1 lg:order-none border-b border-line/5 overflow-hidden">
          <QuadrantTable quadrant={1} products={byQuadrant[1]} isCompare={isCompare} trafficLabel={trafficLabel} />
        </div>
        {/* Bottom-left: Q4 Low Traffic Low Conversion */}
        <div className="order-4 lg:order-none lg:border-r border-line/5 overflow-hidden">
          <QuadrantTable quadrant={4} products={byQuadrant[4]} isCompare={isCompare} trafficLabel={trafficLabel} />
        </div>
        {/* Bottom-right: Q2 Low Traffic High Conversion */}
        <div className="order-2 lg:order-none border-b lg:border-b-0 border-line/5 overflow-hidden">
          <QuadrantTable quadrant={2} products={byQuadrant[2]} isCompare={isCompare} trafficLabel={trafficLabel} />
        </div>
      </div>
    </div>
  )
}
