import { TableScroll } from '../components/ui/DataTable'
import { useState, useMemo, useEffect, useCallback, useRef, useId } from 'react'
import {
  Package, Search, Copy, Trash2, Pencil, X, BarChart3, Plus, GitCompare, Ticket, Upload,
  HeartPulse, AlertTriangle, Percent, Target,
} from 'lucide-react'
// Kartu ringkasan produk = KpiCard gaya Pikat (redesign Tahap 4, 2026-12-02).
import KpiCard from '../components/ui/KpiCard'
import { PlatformIcon } from '../components/PlatformIcon'
import { listProducts, deleteProduct, duplicateProduct, saveProduct } from '../data/calcProducts'
import { computeCalc, productStatus, computePriceTiers } from '../utils/calc'
import { productSummary, productVariations, productVariationsRaw, productFees } from '../utils/product'
import CalcBreakdown from '../components/CalcBreakdown'
import RoasIntelligence from '../components/RoasIntelligence'
import VoucherPanel from '../components/VoucherPanel'
import SegmentedControl from '../components/ui/SegmentedControl'
import Button from '../components/ui/Button'
import { toast, confirmDialog, pesanError } from '../components/ui/feedback'
import useDialogA11y from '../components/ui/useDialogA11y'
import { fmtRp, fmtPersen, fmtDesimal, fmtAngka } from '../utils/format'

// Satu pemformat (audit UI 2026-12-20) — dulu salinan fmt() lokal + toFixed.
const fmt = fmtRp
const x1 = (n) => `${fmtDesimal(n, 1)}×`
// Status kesehatan → token semantik (success/warning/danger).
const STATUS_CLS = {
  red:    { dot: 'bg-danger',  text: 'text-danger',     bg: 'bg-danger/10',  border: 'border-danger/25' },
  yellow: { dot: 'bg-warning', text: 'text-warning-fg', bg: 'bg-warning/10', border: 'border-warning/25' },
  green:  { dot: 'bg-success', text: 'text-success',    bg: 'bg-success/10', border: 'border-success/25' },
}
const marginCls = (st) => (STATUS_CLS[st?.color] || STATUS_CLS.green).text
const marginDot = (st) => (STATUS_CLS[st?.color] || STATUS_CLS.green).dot
const PLATFORM_LABEL = { shopee: 'Shopee', tiktok: 'TikTok' }
// Warna platform satu sumber (token shopee/tiktok): latar tipis + teks merek.
// Dulu isian oranye-500 dengan teks putih (2,8:1) dan TikTok hitam pekat.
const PLATFORM_BADGE = {
  tiktok: 'bg-tiktok/10 text-tiktok border border-tiktok/30',
  shopee: 'bg-shopee/10 text-shopee border border-shopee/30',
}
function PlatformBadge({ platform }) {
  return (
    <span className={`inline-flex items-center gap-1 text-2xs font-bold px-2 py-0.5 rounded-md flex-shrink-0 ${PLATFORM_BADGE[platform] || PLATFORM_BADGE.tiktok}`}>
      <PlatformIcon id={platform} className="w-3 h-3" aria-hidden="true" />
      {PLATFORM_LABEL[platform] || platform}
    </span>
  )
}

// Lampirkan metrik terhitung. Produk ber-varian → ringkasan lintas-varian, plus
// `state`/`calc` dari varian representatif agar konsumen lama (Voucher/Campaign/
// Compare/Dashboard) tetap jalan tanpa perubahan.
function withMetrics(p) {
  const summary = productSummary(p)
  const fees = productFees(p)
  const rep = summary.rep || {}
  const state = {
    ...fees,
    hpp: rep.hpp ?? '', hargaCoret: rep.hargaCoret ?? '', jual: rep.jual ?? '',
    jualCampaign: rep.jualCampaign ?? '', jualFlash: rep.jualFlash ?? '',
  }
  const calc = rep.calc || computeCalc(state)
  return { ...p, summary, state, calc, status: summary.status, variations: productVariations(p) }
}

// Import Katalog pindah ke menu Import Data terpusat (2026-12-03).
export default function ProductsPage({ onOpenProduct, onNewProduct, onNavigate }) {
  const [products, setProducts] = useState([])
  const [tab, setTab] = useState('produk') // 'produk' | 'voucher'

  const [search, setSearch]   = useState('')
  const [fMarket, setFMarket] = useState('all')
  const [fCat, setFCat]       = useState('all')
  const [fStatus, setFStatus] = useState('all')
  const [fMargin, setFMargin] = useState('')   // margin minimal
  const [fRoas, setFRoas]     = useState('')   // ROAS BEP maksimal
  const [selected, setSelected] = useState([]) // ids untuk compare
  const [showCompare, setShowCompare] = useState(false)
  const [detailProduct, setDetailProduct] = useState(null) // produk untuk modal rincian

  // Muat produk dari Supabase (di-scope ke workspace aktif).
  const reload = useCallback(async () => {
    const list = await listProducts()
    setProducts(list.map(withMetrics))
    setSelected(s => s.filter(id => list.some(p => p.id === id)))
  }, [])
  // Muat sekali saat mount / ganti workspace (reload melakukan fetch async).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { reload() }, [reload])

  const categories = useMemo(
    () => [...new Set(products.map(p => p.categoryLabel).filter(Boolean))],
    [products]
  )

  const filtered = useMemo(() => products.filter(p => {
    const q = search.trim().toLowerCase()
    if (q && !(`${p.name} ${p.sku || ''}`.toLowerCase().includes(q))) return false
    if (fMarket !== 'all' && p.platform !== fMarket) return false
    if (fCat !== 'all' && p.categoryLabel !== fCat) return false
    if (fStatus !== 'all' && p.status.key !== fStatus) return false
    if (fMargin !== '' && (p.calc == null || p.calc.marginNoAd < +fMargin)) return false
    if (fRoas !== '' && (p.calc?.roasBep == null || p.calc.roasBep > +fRoas)) return false
    return true
  }), [products, search, fMarket, fCat, fStatus, fMargin, fRoas])

  // Dashboard — realtime atas SELURUH database produk
  const dash = useMemo(() => {
    const withCalc = products.filter(p => p.calc)
    const sehat = products.filter(p => p.status.key === 'sehat').length
    const margins = withCalc.map(p => p.calc.marginNoAd)
    const roass = withCalc.map(p => p.calc.roasBep).filter(r => r != null)
    const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null
    return {
      total: products.length,
      sehat,
      tidakSehat: products.length - sehat,
      marginAvg: avg(margins),
      roasAvg: avg(roass),
    }
  }, [products])

  // Hapus produk WAJIB dikonfirmasi (dulu langsung terhapus sekali klik ikon).
  async function handleDelete(p) {
    const n = p.summary?.count || 1
    const ok = await confirmDialog({
      title: 'Hapus produk?',
      message: <>
        <span className="font-semibold text-ink-strong">{p.name}</span>
        {n > 1 ? ` beserta ${n} variannya` : ''} akan dihapus dari daftar produk, termasuk
        harga, HPP, dan konfigurasi biayanya. Tindakan ini tidak bisa dibatalkan.
      </>,
      confirmLabel: 'Hapus',
      danger: true,
    })
    if (!ok) return
    try {
      await deleteProduct(p.id); await reload()
      toast.success(`"${p.name}" dihapus.`)
    } catch (e) { console.error(e); toast.error(pesanError('Gagal menghapus produk.', e)) }
  }
  async function handleDuplicate(id) {
    try { await duplicateProduct(id); await reload(); toast.success('Produk diduplikasi.') }
    catch (e) { console.error(e); toast.error(pesanError('Gagal menduplikasi produk.', e)) }
  }
  // Tambah varian (dari menu Produk) → simpan + buka di Kalkulator untuk diisi.
  async function handleAddVariation(product) {
    try {
      const clean = v => ({
        name: v.name ?? '', sku: v.sku ?? '', variationId: v.variationId ?? '',
        hpp: v.hpp ?? '', hargaCoret: v.hargaCoret ?? '',
        jual: v.jual ?? '', jualCampaign: v.jualCampaign ?? '', jualFlash: v.jualFlash ?? '',
      })
      const variations = [
        ...productVariationsRaw(product).map(clean),
        { name: '', sku: '', variationId: '', hpp: '', hargaCoret: '', jual: '', jualCampaign: '', jualFlash: '' },
      ]
      const saved = await saveProduct({
        id: product.id, name: product.name, platform: product.platform,
        catalog: product.catalog, image: product.image ?? null, imagePath: product.imagePath ?? null,
        categoryLabel: product.categoryLabel ?? null,
        targetMargin: product.targetMargin ?? null, targetRoas: product.targetRoas ?? null,
        fees: productFees(product), variations,
      })
      setDetailProduct(null)
      await reload()
      onOpenProduct(saved)
    } catch (e) { console.error(e); toast.error(pesanError('Gagal menambah varian.', e)) }
  }
  function toggleSelect(id) {
    setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id])
  }

  const compareProducts = products.filter(p => selected.includes(p.id))

  return (
    <div className="px-4 sm:px-6 py-5 sm:py-6">
      {/* Tabs: Produk | Voucher */}
      <SegmentedControl className="mb-6" ariaLabel="Bagian halaman Produk" value={tab} onChange={setTab}
        options={[
          { value: 'produk', label: 'Produk', icon: Package },
          { value: 'voucher', label: 'Voucher', icon: Ticket },
        ]} />

      {tab === 'voucher' ? (
        <VoucherPanel products={products} />
      ) : (
      <>
      {/* Dashboard */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
        <KpiCard label="Total Produk" value={fmtAngka(dash.total)} icon={Package} tone="blue" />
        <KpiCard label="Produk Sehat" value={fmtAngka(dash.sehat)} icon={HeartPulse} tone="green" />
        <KpiCard label="Tidak Sehat" value={fmtAngka(dash.tidakSehat)} icon={AlertTriangle} tone="red" />
        <KpiCard label="Margin Rata-rata" value={fmtPersen(dash.marginAvg)} icon={Percent} tone="muted" />
        <KpiCard label="ROAS BEP Rata-rata" value={dash.roasAvg != null ? x1(dash.roasAvg) : '—'} icon={Target} tone="muted" />
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {/* Filter punya nama yang terbaca pembaca layar (aria-label), bukan
            hanya placeholder yang hilang saat diketik. */}
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-faint" aria-hidden="true" />
          <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Cari nama / SKU…"
            aria-label="Cari produk berdasarkan nama atau SKU"
            className="w-full bg-fill/5 border border-line/10 rounded-xl pl-9 pr-3 py-2 text-base sm:text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40" />
        </div>
        <Select label="Marketplace" value={fMarket} onChange={setFMarket} options={[['all', 'Semua Marketplace'], ['shopee', 'Shopee'], ['tiktok', 'TikTok']]} />
        <Select label="Kategori" value={fCat} onChange={setFCat} options={[['all', 'Semua Kategori'], ...categories.map(c => [c, c])]} />
        <Select label="Status kesehatan" value={fStatus} onChange={setFStatus} options={[['all', 'Semua Status'], ['sehat', 'Sehat'], ['optimasi', 'Perlu Optimasi'], ['tidak-layak', 'Tidak Layak']]} />
        <input type="number" inputMode="decimal" value={fMargin} onChange={e => setFMargin(e.target.value)} placeholder="Margin ≥ %"
          aria-label="Margin bersih minimal (%)"
          className="w-28 bg-fill/5 border border-line/10 rounded-xl px-3 py-2 text-base sm:text-sm text-ink num focus:outline-none focus:ring-2 focus:ring-accent/40" />
        <input type="number" inputMode="decimal" value={fRoas} onChange={e => setFRoas(e.target.value)} placeholder="ROAS ≤ ×"
          aria-label="ROAS BEP maksimal (×)"
          className="w-28 bg-fill/5 border border-line/10 rounded-xl px-3 py-2 text-base sm:text-sm text-ink num focus:outline-none focus:ring-2 focus:ring-accent/40" />
        <Button variant="secondary" icon={Upload} onClick={() => onNavigate?.('import', { tipe: 'katalog' })}>
          Import Katalog
        </Button>
        <Button variant="primary" icon={Plus} onClick={onNewProduct}>Produk Baru</Button>
      </div>

      {/* Compare bar */}
      {selected.length > 0 && (
        <div className="flex items-center justify-between gap-3 mb-4 px-4 py-2.5 rounded-xl bg-blue-600/10 border border-blue-600/20">
          <span className="text-sm text-ink-muted" aria-live="polite">
            {selected.length} produk dipilih untuk dibandingkan
            {selected.length < 2 && <span className="text-ink-faint"> · pilih minimal 2</span>}
          </span>
          <div className="flex items-center gap-2">
            <button onClick={() => setSelected([])} className="text-xs text-ink-faint hover:text-ink">Batal</button>
            <Button variant="primary" size="sm" icon={GitCompare} onClick={() => setShowCompare(true)} disabled={selected.length < 2}>
              Bandingkan
            </Button>
          </div>
        </div>
      )}

      {/* Product grid */}
      {filtered.length === 0 ? (
        <div className="bg-surface rounded-2xl border border-line/10 shadow-sm flex flex-col items-center justify-center text-center p-12 min-h-[240px]">
          <div className="w-12 h-12 rounded-2xl tone-accent flex items-center justify-center mb-3">
            <Package className="w-6 h-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-ink">{products.length === 0 ? 'Belum ada produk tersimpan' : 'Tidak ada produk yang cocok'}</p>
          <p className="text-xs text-ink-faint mt-1 max-w-[260px]">
            {products.length === 0 ? 'Hitung sebuah produk di Kalkulator, lalu klik “Simpan Produk”.' : 'Coba ubah filter atau kata kunci pencarian.'}
          </p>
          {/* Empty state dengan aksi langsung, bukan hanya teks petunjuk. */}
          {products.length === 0 ? (
            <Button variant="primary" icon={Plus} onClick={onNewProduct} className="mt-4">Hitung produk di Kalkulator</Button>
          ) : (
            <Button variant="secondary" className="mt-4" onClick={() => {
              setSearch(''); setFMarket('all'); setFCat('all'); setFStatus('all'); setFMargin(''); setFRoas('')
            }}>Reset filter</Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map(p => (
            <ProductCard key={p.id} p={p}
              selected={selected.includes(p.id)}
              onSelect={() => toggleSelect(p.id)}
              onShowDetail={() => setDetailProduct(p)}
              onOpen={() => onOpenProduct(p)}
              onDuplicate={() => handleDuplicate(p.id)}
              onDelete={() => handleDelete(p)} />
          ))}
        </div>
      )}
      </>
      )}


      {showCompare && (
        <CompareModal products={compareProducts} onClose={() => setShowCompare(false)} />
      )}

      {detailProduct && (
        <ProductDetailModal
          p={detailProduct}
          onClose={() => setDetailProduct(null)}
          onAddVariation={() => handleAddVariation(detailProduct)}
          onOpen={() => { const prod = detailProduct; setDetailProduct(null); onOpenProduct(prod) }} />
      )}
    </div>
  )
}

function Select({ value, onChange, options, label }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} aria-label={label}
      className="bg-fill/5 border border-line/10 rounded-xl px-3 py-2 text-base sm:text-sm text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/40 max-w-[180px]">
      {options.map(([v, l]) => <option key={v} value={v} className="bg-surface">{l}</option>)}
    </select>
  )
}

function ProductCard({ p, selected, onSelect, onShowDetail, onOpen, onDuplicate, onDelete }) {
  const s = STATUS_CLS[p.status.color] || STATUS_CLS.green
  const calc = p.calc
  return (
    <div className={`bg-surface border rounded-2xl p-4 shadow-sm transition-colors ${selected ? 'border-blue-600/50 ring-1 ring-blue-600/30' : 'border-line/10 hover:border-line/20'}`}>
      {/* Area kartu bisa diklik mouse; untuk keyboard/pembaca layar, nama
          produk adalah <button> sungguhan yang membuka rincian yang sama. */}
      <div className="cursor-pointer" onClick={onShowDetail}>
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            {p.image && (
              <img src={p.image} alt="" loading="lazy"
                className="w-10 h-10 rounded-lg object-cover border border-line/10 flex-shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 mb-0.5">
                <PlatformBadge platform={p.platform} />
                <button type="button" onClick={e => { e.stopPropagation(); onShowDetail() }}
                  title="Lihat rincian kalkulasi"
                  className="min-w-0 text-left text-sm font-semibold text-ink-strong truncate rounded hover:underline">
                  {p.name}
                </button>
              </div>
              <p className="text-2xs text-ink-faint truncate">
                {p.summary.count > 1 ? `${p.summary.count} varian` : (p.sku || 'tanpa SKU')}{p.categoryLabel ? ` · ${p.categoryLabel}` : ''}
              </p>
            </div>
          </div>
          <label className="flex-shrink-0 cursor-pointer mt-0.5" onClick={e => e.stopPropagation()}>
            <input type="checkbox" checked={selected} onChange={onSelect} className="accent-blue-600 w-4 h-4"
              aria-label={`Pilih ${p.name} untuk dibandingkan`} />
          </label>
        </div>

        {p.summary.count > 1 ? (
          <div className="grid grid-cols-2 gap-y-2 gap-x-3 mb-3">
            <Metric label="Varian" value={p.summary.count} />
            <Metric label="Sudah ada harga" value={`${p.summary.priced}/${p.summary.count}`} cls={p.summary.needPrice ? 'text-warning-fg' : 'text-ink-strong'} />
            <Metric label="Margin Bersih" value={p.summary.marginMin != null ? `${fmtDesimal(p.summary.marginMin, 0)}–${fmtPersen(p.summary.marginMax, 0)}` : '—'} />
            <Metric label="Varian Rugi" value={p.summary.losing} cls={p.summary.losing ? 'text-danger' : 'text-ink-strong'} />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-y-2 gap-x-3 mb-3">
            <Metric label="Harga Jual" value={calc ? fmt(calc.h) : '—'} />
            <Metric label="Profit Bersih" value={calc ? fmt(calc.profit) : '—'} cls={!calc ? 'text-ink-faint' : calc.profit >= 0 ? 'text-success' : 'text-danger'} />
            <Metric label="Margin Bersih" value={calc ? fmtPersen(calc.marginNoAd) : '—'} />
            <Metric label="ROAS BEP" value={calc?.roasBep != null ? x1(calc.roasBep) : '—'} />
          </div>
        )}
      </div>

      <div className="flex items-center justify-between">
        <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-lg ${s.bg} ${s.text}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} aria-hidden="true" />{p.status.label}
        </span>
        <div className="flex items-center gap-1">
          <IconBtn title={`Buka ${p.name} di kalkulator`} onClick={onOpen}><Pencil className="w-3.5 h-3.5" /></IconBtn>
          <IconBtn title={`Duplikat ${p.name}`} onClick={onDuplicate}><Copy className="w-3.5 h-3.5" /></IconBtn>
          <IconBtn title={`Hapus ${p.name}`} onClick={onDelete} danger><Trash2 className="w-3.5 h-3.5" /></IconBtn>
        </div>
      </div>
    </div>
  )
}

function Metric({ label, value, cls = 'text-ink-strong' }) {
  return (
    <div>
      <p className="text-2xs text-ink-faint">{label}</p>
      <p className={`text-sm font-bold num ${cls}`}>{value}</p>
    </div>
  )
}

function IconBtn({ children, onClick, title, danger }) {
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick}
      className={`p-2 rounded-lg transition-colors [&>svg]:pointer-events-none ${danger ? 'text-ink-faint hover:text-red-400 hover:bg-red-500/10' : 'text-ink-faint hover:text-ink hover:bg-fill/8'}`}>
      {children}
    </button>
  )
}

// Rata-rata metrik lintas-varian ber-harga — dipakai ROAS Intelligence untuk
// produk multi-varian (SKU/HPP berbeda-beda). ROAS BEP dihitung ulang dari
// rata-rata harga ÷ rata-rata profit agar konsisten dgn rumus calc.js.
function averageVariantCalc(variations) {
  const pv = (variations || []).filter(v => v.calc)
  if (!pv.length) return null
  const avg = arr => arr.reduce((a, b) => a + b, 0) / arr.length
  const h = avg(pv.map(v => v.calc.h))
  const profitNoAd = avg(pv.map(v => v.calc.profitNoAd))
  const marginNoAd = avg(pv.map(v => v.calc.marginNoAd))
  const roasBep = profitNoAd > 0 ? Math.ceil((h / profitNoAd) * 10) / 10 : null
  return { n: pv.length, h, profitNoAd, marginNoAd, roasBep }
}

function VariationsTable({ variations }) {
  return (
    <div>
      <p className="text-xs font-semibold text-ink-muted mb-2">{variations.length} Varian · margin per unit (sebelum iklan)</p>
      <div className="border border-line/10 rounded-xl divide-y divide-line/8 overflow-hidden">
        {variations.map((v, i) => {
          const st = v.calc ? productStatus(v.calc.marginNoAd) : null
          const dot = !st ? 'bg-fill/30' : marginDot(st)
          return (
            <div key={i} className="flex items-center gap-2 px-3 py-2">
              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dot}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-body-sm text-ink-strong truncate">{v.name || '(tanpa varian)'}</p>
                <p className="text-2xs text-ink-faint truncate">{v.sku || 'tanpa SKU'}{(+v.hargaCoret > 0) ? ` · coret ${fmt(+v.hargaCoret)}` : ''}</p>
              </div>
              <div className="text-right flex-shrink-0">
                {v.calc ? (
                  <>
                    <p className="text-body-sm font-semibold text-ink-strong num">{fmt(v.calc.h)}</p>
                    <p className={`text-2xs font-medium num ${marginCls(st)}`}>{fmtPersen(v.calc.marginNoAd)}</p>
                  </>
                ) : (
                  <span className="text-2xs text-warning-fg">belum ada harga jual</span>
                )}
              </div>
            </div>
          )
        })}
      </div>
      <p className="text-2xs text-ink-faint mt-2">Atur HPP &amp; Harga Jual tiap varian di Kalkulator.</p>
    </div>
  )
}

function ProductDetailModal({ p, onClose, onOpen, onAddVariation }) {
  const c = p.calc
  const isTikTok = p.platform === 'tiktok'
  const tiers = computePriceTiers(p.state || {})
  const dlgRef = useRef(null)
  useDialogA11y(dlgRef, onClose)
  const fid = useId()
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div ref={dlgRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={`${fid}-judul`}
        className="bg-surface w-full max-w-md rounded-2xl border border-line/10 shadow-2xl flex flex-col max-h-[88vh] outline-none" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-line/8 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {p.image && (
              <img src={p.image} alt="" className="w-11 h-11 rounded-xl object-cover border border-line/10 flex-shrink-0" />
            )}
            <div className="min-w-0">
              <h2 id={`${fid}-judul`} className="font-semibold text-ink-strong truncate">{p.name}</h2>
              <p className="text-2xs text-ink-faint truncate">
                {PLATFORM_LABEL[p.platform] || p.platform}{p.categoryLabel ? ` · ${p.categoryLabel}` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="text-ink-muted hover:text-ink flex-shrink-0"><X className="w-5 h-5" /></button>
        </div>
        <div className="overflow-auto p-5 space-y-4">
          {p.summary?.count > 1 ? (
            <>
              <VariationsTable variations={p.variations} />
              {(() => {
                const a = averageVariantCalc(p.variations)
                if (!a) return null
                return (
                  <div className="space-y-2">
                    <p className="text-2xs text-ink-faint">
                      Rata-rata {a.n} varian ber-harga{a.n < p.summary.count ? ` (dari ${p.summary.count})` : ''} — harga & HPP tiap varian bisa berbeda.
                    </p>
                    <RoasIntelligence hargaJual={a.h} profit={a.profitNoAd} margin={a.marginNoAd} roasBep={a.roasBep} showHealth={false} />
                  </div>
                )
              })()}
            </>
          ) : c ? (
            <>
              <RoasIntelligence hargaJual={c.h} profit={c.profitNoAd} margin={c.marginNoAd} roasBep={c.roasBep} showHealth={false} />
              {tiers.length > 1 && (
                <div className="bg-fill/5 rounded-xl p-3">
                  <p className="text-xs font-semibold text-ink-muted mb-2">Perbandingan Harga</p>
                  <div className="space-y-1.5">
                    {tiers.map(ti => {
                      const st = productStatus(ti.calc.marginNoAd)
                      const txt = marginCls(st)
                      const dot = marginDot(st)
                      return (
                        <div key={ti.key} className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-1.5 text-ink">
                            <span className={`w-1.5 h-1.5 rounded-full ${dot}`} aria-hidden="true" />{ti.label}
                            {ti.belowBep && <span className="text-2xs text-danger">· di bawah BEP</span>}
                          </span>
                          <span className="flex items-center gap-2 num">
                            <span className="text-ink-faint">{fmt(ti.price)}</span>
                            <span className={`font-semibold ${ti.calc.profitNoAd >= 0 ? 'text-ink-strong' : 'text-danger'}`}>{fmt(ti.calc.profitNoAd)}</span>
                            <span className={`font-medium w-12 text-right ${txt}`}>{fmtPersen(ti.calc.marginNoAd)}</span>
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
              <CalcBreakdown c={c} isTikTok={isTikTok} />
            </>
          ) : (
            <p className="text-sm text-ink-faint text-center py-6">Belum ada data kalkulasi untuk produk ini.</p>
          )}
          <div className="flex gap-2">
            <Button variant="secondary" icon={Plus} onClick={onAddVariation} className="flex-shrink-0">Varian</Button>
            <Button variant="primary" icon={Pencil} onClick={onOpen} className="flex-1">Buka di Kalkulator</Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function CompareModal({ products, onClose }) {
  const rows = [
    ['Harga Jual',     p => p.calc ? fmt(p.calc.h) : '—'],
    ['Profit Bersih',  p => p.calc ? fmt(p.calc.profit) : '—'],
    ['Margin Bersih',  p => p.calc ? fmtPersen(p.calc.marginNoAd) : '—'],
    ['ROAS BEP',       p => p.calc?.roasBep != null ? x1(p.calc.roasBep) : '—'],
    ['Health Score',   p => p.status.label],
  ]
  const dlgRef = useRef(null)
  useDialogA11y(dlgRef, onClose)
  const fid = useId()
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div ref={dlgRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={`${fid}-judul`}
        className="bg-surface w-full max-w-3xl rounded-2xl border border-line/10 shadow-2xl flex flex-col max-h-[82vh] outline-none" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-line/8 flex-shrink-0">
          <h2 id={`${fid}-judul`} className="font-semibold text-ink-strong flex items-center gap-2"><BarChart3 className="w-4 h-4 text-blue-400" aria-hidden="true" /> Perbandingan Produk</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="text-ink-muted hover:text-ink"><X className="w-5 h-5" /></button>
        </div>
        <div className="overflow-auto p-5">
          <TableScroll stickyFirst>
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr>{[
                <th key="__h" scope="col" className="text-left text-xs font-medium text-ink-faint p-2">Metrik</th>,
                ...products.map(p => (
                  <th key={p.id} scope="col" className="num text-xs font-semibold text-ink-strong p-2 min-w-[120px]">{p.name}</th>
                )),
              ]}</tr>
            </thead>
            <tbody>
              {rows.map(([label, fn]) => (
                <tr key={label} className="border-t border-line/8">{[
                  <td key="__l" className="text-left text-ink-muted p-2">{label}</td>,
                  ...products.map(p => (
                    <td key={p.id} className="num text-ink p-2">{fn(p)}</td>
                  )),
                ]}</tr>
              ))}
            </tbody>
          </table>
          </TableScroll>
        </div>
      </div>
    </div>
  )
}
