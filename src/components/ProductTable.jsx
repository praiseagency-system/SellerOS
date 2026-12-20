import { useState, useMemo, Fragment } from 'react'
import { ArrowUpDown, ArrowUp, ArrowDown, RotateCcw, ChevronRight, ChevronDown, Search, X } from 'lucide-react'
import ProductBreakdown from './ProductBreakdown'
import { QUADRANT_CONFIG, fmtNum, fmtIDR } from '../utils/quadrantUtils'
import { fmtDesimal, KOSONG } from '../utils/format'
import PlatformTag from './PlatformTag'
import { TableScroll, usePaged, Pager } from './ui/DataTable'

// `num`: kolom angka → rata kanan + digit lebar-sama (.num).
const COLUMNS = [
  { key: 'nama_produk', label: 'Produk', sortable: true },
  { key: 'quadrant', label: 'Kuadran', sortable: true },
  { key: 'pengunjung', label: 'TRAFFIC', sortable: true, num: true },
  { key: 'ctr', label: 'CTR', sortable: true, num: true },
  { key: 'conversion_rate', label: 'Konversi', sortable: true, num: true },
  { key: 'atc_rate', label: 'ATC Rate', sortable: true, num: true },
  { key: 'pesanan', label: 'Pesanan', sortable: true, num: true },
  { key: 'total_penjualan', label: 'Total Penjualan', sortable: true, num: true },
]

const pct = (v) => (v == null ? KOSONG : `${fmtDesimal(v, 2)}%`)
const ARIA_SORT = { asc: 'ascending', desc: 'descending' }

// onReset: buka Import Data untuk mengganti file periode ini (dulu tombol
// "Ganti File" dirender tanpa handler — tak melakukan apa-apa). Tanpa
// handler, tombol tidak ditampilkan.
// crThreshold: ambang CR (benchmark) tampilan ini — hanya untuk tooltip.
// Warna CR diambil dari kuadran produk (Q1/Q2 = CR ≥ ambang), yaitu benchmark
// yang SUDAH dihitung kode per produk/platform, bukan ambang tetap 2%/1%.
export default function ProductTable({ products, activeQuadrant, onReset, trafficLabel = 'Pengunjung', crThreshold }) {
  const [sort, setSort] = useState({ key: 'pengunjung', dir: 'desc' })
  const [search, setSearch] = useState('')
  const [openRow, setOpenRow] = useState(null)

  function toggleSort(key) {
    setSort(prev =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'desc' }
    )
  }

  const filtered = useMemo(() => {
    let list = products
    if (search.trim()) {
      const q = search.toLowerCase()
      list = list.filter(p => p.nama_produk.toLowerCase().includes(q))
    }
    return [...list].sort((a, b) => {
      const aVal = a[sort.key] ?? -Infinity
      const bVal = b[sort.key] ?? -Infinity
      if (typeof aVal === 'string') {
        return sort.dir === 'asc'
          ? aVal.localeCompare(bVal)
          : bVal.localeCompare(aVal)
      }
      return sort.dir === 'asc' ? aVal - bVal : bVal - aVal
    })
  }, [products, sort, search])

  // Diurut & disaring dulu atas seluruh produk, baru dipotong per halaman.
  const pg = usePaged(filtered)

  function SortIcon({ col }) {
    if (sort.key !== col) return <ArrowUpDown className="w-3 h-3 opacity-40" aria-hidden="true" />
    return sort.dir === 'asc'
      ? <ArrowUp className="w-3 h-3" aria-hidden="true" />
      : <ArrowDown className="w-3 h-3" aria-hidden="true" />
  }
  const crTip = (high) => crThreshold == null ? undefined
    : `${high ? 'Di atas' : 'Di bawah'} ambang CR ${fmtDesimal(crThreshold, 2)}% (benchmark kuadran)`

  return (
    <div className="bg-surface rounded-2xl border border-line/10">
      <div className="flex items-center justify-between gap-3 flex-wrap px-5 py-4 border-b border-line/10">
        <div className="flex items-center gap-3">
          <h3 className="font-semibold text-ink-strong text-sm">
            Daftar Produk
            {activeQuadrant && (
              <span className={`ml-2 text-xs font-semibold px-2 py-0.5 rounded-full ${QUADRANT_CONFIG[activeQuadrant].tone}`}>
                Q{activeQuadrant} · {QUADRANT_CONFIG[activeQuadrant].short}
              </span>
            )}
          </h3>
          <span className="text-xs text-ink-muted num" aria-live="polite">{filtered.length} produk</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <label htmlFor="cari-produk-kuadran" className="sr-only">Cari produk</label>
            <Search className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              id="cari-produk-kuadran"
              type="search"
              placeholder="Cari produk…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="bg-fill/5 border border-line/10 rounded-lg pl-8 pr-8 py-1.5 text-base sm:text-xs text-ink-strong placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-accent w-48 [&::-webkit-search-cancel-button]:hidden"
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} aria-label="Hapus pencarian"
                className="absolute right-1 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-md text-ink-faint hover:text-ink hover:bg-fill/10 transition-colors">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              title="Buka Import Data untuk mengganti file periode ini"
              className="flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink border border-line/10 rounded-lg px-3 py-1.5 transition-colors"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Ganti File
            </button>
          )}
        </div>
      </div>

      <TableScroll stickyFirst className="px-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line/10">
              {/* Header urut = <button> di dalam <th> + aria-sort, supaya bisa
                  dipakai keyboard & terbaca pembaca layar (dulu <th onClick>). */}
              {COLUMNS.map(col => (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={sort.key === col.key ? ARIA_SORT[sort.dir] : undefined}
                  className={`px-4 py-3 text-xs font-medium text-ink-muted whitespace-nowrap ${
                    col.num ? 'text-right' : 'text-left'} ${col.key === 'nama_produk' ? 'min-w-56' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(col.key)}
                    className={`inline-flex items-center gap-1 uppercase tracking-[inherit] hover:text-ink transition-colors rounded ${col.num ? 'flex-row-reverse' : ''}`}
                    title={col.key === 'pengunjung'
                      ? 'Jumlah pengguna unik yang menunjukkan intent dengan mengklik atau mengunjungi halaman produk dari Shopee dan TikTok Shop.'
                      : undefined}>
                    {col.label === 'TRAFFIC' ? trafficLabel : col.label}
                    <SortIcon col={col.key} />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line/5">
            {pg.paged.map((p, i) => {
              const cfg = QUADRANT_CONFIG[p.quadrant]
              const canOpen = Array.isArray(p.breakdown) && p.breakdown.length > 0
              const isOpen = openRow === p.kode_produk
              const Chev = isOpen ? ChevronDown : ChevronRight
              return (
                <Fragment key={p.kode_produk + i}>
                <tr className="hover:bg-fill/5 transition-colors">
                  <td className="px-4 py-3">
                    <div className="max-w-xs flex items-start gap-1.5">
                      {canOpen && (
                        <button type="button" onClick={() => setOpenRow(isOpen ? null : p.kode_produk)}
                          title="Lihat rincian per marketplace"
                          aria-label={`${isOpen ? 'Tutup' : 'Lihat'} rincian per marketplace: ${p.nama_produk}`}
                          aria-expanded={isOpen}
                          className="-mt-0.5 -ml-1 w-6 h-6 flex items-center justify-center rounded-md text-ink-faint hover:text-ink hover:bg-fill/10 flex-shrink-0 transition-colors">
                          <Chev className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <div className="min-w-0">
                      <p className="text-ink text-xs font-medium leading-snug line-clamp-2">
                        {p.nama_produk}
                      </p>
                      <PlatformTag product={p} />
                      <p className="text-ink-muted text-xs mt-0.5">{p.displayCode || p.kode_produk}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {cfg && (
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${cfg.tone}`} title={cfg.desc}>
                        Q{p.quadrant} · {cfg.short}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-ink text-xs whitespace-nowrap num text-right">
                    {p.pengunjung == null ? KOSONG : fmtNum(p.pengunjung)}
                  </td>
                  {/* CTR — hanya ada di import TikTok, '—' untuk Shopee & data lama */}
                  <td className="px-4 py-3 text-ink-muted text-xs whitespace-nowrap num text-right"
                    title={p.ctr_derived ? 'dihitung dari Klik Unik ÷ Tayangan (bukan kolom CTR resmi)' : undefined}>
                    {p.ctr != null ? `${pct(p.ctr)}${p.ctr_derived ? '*' : ''}` : KOSONG}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap num text-right">
                    {(() => {
                      const high = p.quadrant === 1 || p.quadrant === 2
                      return (
                        <span className={`text-xs font-semibold ${p.conversion_rate == null ? 'text-ink-faint' : high ? 'text-success' : 'text-danger'}`}
                          title={p.conversion_rate == null ? undefined : crTip(high)}>
                          {pct(p.conversion_rate)}
                        </span>
                      )
                    })()}
                  </td>
                  <td className="px-4 py-3 text-ink-muted text-xs whitespace-nowrap num text-right">
                    {pct(p.atc_rate)}
                  </td>
                  <td className="px-4 py-3 text-ink text-xs whitespace-nowrap num text-right">
                    {p.pesanan == null ? KOSONG : fmtNum(p.pesanan)}
                  </td>
                  <td className="px-4 py-3 text-ink text-xs whitespace-nowrap num text-right">
                    {p.total_penjualan == null ? KOSONG : fmtIDR(p.total_penjualan)}
                  </td>
                </tr>
                {isOpen && (
                  <tr>
                    <td colSpan={COLUMNS.length} className="px-4 pb-3">
                      <ProductBreakdown product={p} />
                    </td>
                  </tr>
                )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </TableScroll>

      {filtered.length === 0 && (
        <div className="text-center py-12 text-ink-muted text-sm">
          Tidak ada produk ditemukan
        </div>
      )}
      <div className="px-5 pb-4">
        <Pager {...pg} unit="produk" />
      </div>
    </div>
  )
}
