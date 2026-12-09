// Import Data — SATU menu untuk semua upload data (gaya halaman Import Pikat,
// 2026-12-03). Dulu tiap jenis import ada di halamannya sendiri (Monitoring GMV
// Max, modal Performa Toko, panel Kuadran, modal Katalog). Logika parse &
// simpan tiap jenis TIDAK berubah — panel lamanya dipasang di sini apa adanya,
// masing-masing dengan alur upload yang sesuai sumbernya.
//
// Tipe awal: prop `initialType` (dari tombol "Import" di halaman lain lewat
// onNavigate('import', { tipe })) atau `?tipe=` di URL.
import { useState } from 'react'
import { Zap, Store, LayoutGrid, Package, History, ArrowRight } from 'lucide-react'
import SegmentedControl from '../components/ui/SegmentedControl'
import SectionCard from '../components/ui/SectionCard'
import Button from '../components/ui/Button'
import InputPage from './gmvmax/InputPage'
import ImportPage from './ImportPage'
import StoreImportPanel from '../components/import/StoreImportPanel'
import CatalogImportModal from '../components/CatalogImportModal'
import { useQuadrant } from '../contexts/QuadrantContext'

const IMPORT_TYPES = [
  {
    id: 'gmvmax', label: 'Iklan GMV Max', icon: Zap,
    title: 'Iklan GMV Max (TikTok Shop)',
    desc: 'Sinkron otomatis dari TikTok GMV Max API; upload manual "creative data for product campaigns" (.xlsx) sebagai cadangan — 1 file = 1 hari.',
    open: { page: 'gmv_dashboard', label: 'Buka GMV Max' },
  },
  {
    id: 'toko', label: 'Pesanan Toko', icon: Store,
    title: 'Pesanan Toko (Performa Toko)',
    desc: 'Ekspor pesanan bulanan Shopee atau TikTok Shop/Tokopedia (.xlsx/.csv). Pilih platform & bulan dulu; boleh beberapa file sekaligus.',
    open: { page: 'performance', label: 'Buka Performa Toko' },
  },
  {
    id: 'kuadran', label: 'Kuadran Traffic', icon: LayoutGrid,
    title: 'Performa Produk (Kuadran Traffic)',
    desc: 'Laporan performa produk bulanan Shopee/TikTok, opsional + file iklan. Kolom dipetakan otomatis dan ditampilkan untuk dicek sebelum disimpan.',
    open: { page: 'quadrant', label: 'Buka Kuadran' },
  },
  {
    id: 'katalog', label: 'Katalog Produk', icon: Package,
    title: 'Katalog Produk',
    desc: 'File "Kelola Harga & Stok" Shopee atau "Sales Information" TikTok (.xlsx). Produk yang sudah ada dilewati; HPP & harga jual diisi di Kalkulator.',
    open: { page: 'products', label: 'Buka Produk' },
  },
]

const isType = (t) => IMPORT_TYPES.some(x => x.id === t)
const urlType = () => {
  try { return new URLSearchParams(window.location.search).get('tipe') } catch { return null }
}

export default function ImportCenterPage({ initialType, onNavigate }) {
  const [tipe, setTipe] = useState(() =>
    isType(initialType) ? initialType : isType(urlType()) ? urlType() : 'gmvmax')
  const { setShowHistory, sessions } = useQuadrant()
  const cur = IMPORT_TYPES.find(x => x.id === tipe)

  return (
    <div className="px-4 sm:px-6 py-5 sm:py-6 max-w-3xl space-y-5">
      <SectionCard>
        <p className="text-sm font-semibold text-ink mb-2">Tipe Data</p>
        <SegmentedControl
          ariaLabel="Tipe data yang diimport" value={tipe} onChange={setTipe}
          options={IMPORT_TYPES.map(t => ({ value: t.id, label: t.label, icon: t.icon }))}
        />
        <p className="text-xs text-ink-faint mt-3 leading-relaxed">{cur.desc}</p>
      </SectionCard>

      <SectionCard
        flush icon={cur.icon} title={cur.title}
        right={<>
          {tipe === 'kuadran' && (
            <Button size="sm" icon={History} onClick={() => setShowHistory(true)}>
              Riwayat{sessions?.length ? ` · ${sessions.length}` : ''}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => onNavigate?.(cur.open.page)} className="!text-blue-400 hover:!text-blue-300">
            {cur.open.label} <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Button>
        </>}
      >
        {/* key: ganti tipe = panel baru, state upload tipe lain tak terbawa */}
        <div key={tipe} className={tipe === 'kuadran' ? '' : 'px-5 pb-5'}>
          {tipe === 'gmvmax' && <InputPage embedded />}
          {tipe === 'toko' && <StoreImportPanel />}
          {tipe === 'kuadran' && <ImportPage embedded onImported={() => onNavigate?.('quadrant')} />}
          {tipe === 'katalog' && <CatalogImportModal inline onImported={() => {}} />}
        </div>
      </SectionCard>
    </div>
  )
}
