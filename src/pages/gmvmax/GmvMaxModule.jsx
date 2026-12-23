// Pembungkus modul GMV Max: kontrol periode (di header via HeaderSlot) lalu render
// sub-halaman sesuai `page`. Dipakai App.jsx untuk semua route gmv_*.
import { Loader2, CloudOff } from 'lucide-react'
import { useGmvMax } from '../../contexts/GmvMaxContext'
import GmvPeriodControl from '../../components/gmvmax/GmvPeriodControl'
import DashboardPage from './DashboardPage'
import OverviewPage from './OverviewPage'
import CampaignAdsPage from './CampaignAdsPage'
import CreatorPage from './CreatorPage'
import ProductPage from './ProductPage'
import InsightPage from './InsightPage'
import BoostPage from './BoostPage'
import InputPage from './InputPage'
import LogPage from './LogPage'
import FeatureRegistryPage from './FeatureRegistryPage'

const PAGES = {
  gmv_dashboard: DashboardPage,
  gmv_overview: OverviewPage,
  gmv_campaign: CampaignAdsPage,
  gmv_creator: CreatorPage,
  gmv_product: ProductPage,
  gmv_insight: InsightPage,
  gmv_boost: BoostPage,
  gmv_log: LogPage,
  gmv_input: InputPage,
  gmv_features: FeatureRegistryPage,
}

// Halaman yang tidak menghitung apa pun dari baris video/produk.
const TANPA_DATA_IKLAN = new Set(['gmv_log', 'gmv_input', 'gmv_features'])

function GagalMuat({ onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center py-28 px-4 text-center">
      <CloudOff className="w-7 h-7 text-amber-500 mb-3" aria-hidden="true" />
      <p className="text-ink-strong font-semibold mb-1">Data belum berhasil dimuat</p>
      <p className="text-sm text-ink-faint max-w-sm mb-4">Server sedang lambat. Datamu tidak hilang. Coba lagi, atau pilih rentang tanggal yang lebih pendek.</p>
      <button onClick={onRetry} className="px-4 py-2 rounded-lg bg-accent text-white text-sm font-medium">Coba lagi</button>
    </div>
  )
}

export default function GmvMaxModule({ page, onNavigate }) {
  const { hasData, loading, loadFailed, firstDataLoading, retryLoad } = useGmvMax()
  const Page = PAGES[page] || DashboardPage

  if (loading) {
    return <div className="flex items-center justify-center py-32">
      <Loader2 className="w-6 h-6 text-accent animate-spin" />
    </div>
  }

  return (
    <div>
      {/* Tombol Upload dihapus (2026-07-12) — upload cukup lewat menu Import
          Data. Modal upload tetap ada utk CTA empty-state halaman.
          Top-strip periode dipindah ke kanan atas judul (redesign Pikat
          Tahap 3) lewat HeaderSlot — isi & perilakunya sama. */}
      {hasData && page !== 'gmv_input' && (
        <GmvPeriodControl />
      )}
      {/* Upload pindah ke menu Import Data terpusat (2026-12-03). */}
      {!TANPA_DATA_IKLAN.has(page) && loadFailed ? <GagalMuat onRetry={retryLoad} />
      : !TANPA_DATA_IKLAN.has(page) && firstDataLoading ? (
        <div className="flex items-center justify-center py-32" role="status" aria-label="Memuat data"><Loader2 className="w-6 h-6 text-accent animate-spin" aria-hidden="true" /></div>
      ) :
      <Page onOpenUpload={() => onNavigate?.('import', { tipe: 'gmvmax' })} onNavigate={onNavigate} />}
    </div>
  )
}
