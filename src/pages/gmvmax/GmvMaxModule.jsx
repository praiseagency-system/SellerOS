// Pembungkus modul GMV Max: kontrol periode (di header via HeaderSlot) lalu render
// sub-halaman sesuai `page`. Dipakai App.jsx untuk semua route gmv_*.
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useGmvMax } from '../../contexts/GmvMaxContext'
import { UploadModal } from '../../components/gmvmax/modals'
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

export default function GmvMaxModule({ page, onNavigate }) {
  const { hasData, loading } = useGmvMax()
  const [showUpload, setShowUpload] = useState(false)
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
      <Page onOpenUpload={() => setShowUpload(true)} onNavigate={onNavigate} />
      {showUpload && <UploadModal onClose={() => setShowUpload(false)} />}
    </div>
  )
}
