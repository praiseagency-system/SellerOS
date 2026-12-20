import { useState, useEffect, useCallback } from 'react'
import { Megaphone, CalendarRange } from 'lucide-react'
import { listProducts } from '../data/calcProducts'
import { productSummary, productVariations, productFees } from '../utils/product'
import { computeCalc } from '../utils/calc'
import CampaignPanel from '../components/CampaignPanel'
import CampaignByProductPanel from '../components/CampaignByProductPanel'
import SegmentedControl from '../components/ui/SegmentedControl'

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

const TABS = [
  { id: 'list', label: 'Daftar Campaign', icon: Megaphone },
  { id: 'product', label: 'Campaign per Produk', icon: CalendarRange },
]

export default function CampaignPage({ onOpenProduct }) {
  const [products, setProducts] = useState([])
  const [tab, setTab] = useState('list') // list | product

  const reload = useCallback(async () => {
    const list = await listProducts()
    setProducts(list.map(withMetrics))
  }, [])

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { reload() }, [reload])

  return (
    <div className="px-4 sm:px-6 py-5 sm:py-6">
      <SegmentedControl className="mb-6" ariaLabel="Bagian halaman Campaign" value={tab} onChange={setTab}
        options={TABS.map(t => ({ value: t.id, label: t.label, icon: t.icon }))} />
      {tab === 'list'
        ? <CampaignPanel products={products} />
        : <CampaignByProductPanel products={products} onOpenProduct={onOpenProduct} onOpenCampaigns={() => setTab('list')} />}
    </div>
  )
}
