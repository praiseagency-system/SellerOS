// Next To-do — satu daftar kerja per tab, tindakan paling penting di atas.
// Tab: Iklan (GMV Max) · Campaign · Produk/Toko · Rekap (khusus Owner).
// Meniru Next to-do Pikat:
//   • tiap to-do: severity, alasan, nilai yang dipertaruhkan, tombol ke halamannya
//   • Selesai wajib pilih hasil; Tunda wajib pilih alasan & menyembunyikan 7 hari
//   • tunda ke-3 naik ke Owner (dijaga RPC todo_act, migrasi 0070)
//   • to-do iklan yang selesai ikut dicatat di Log Optimasi
//   • cek 7 hari membuka lagi to-do yang belum membaik (0071)
// Pemuatan & aturan: pages/nexttodo/useTodoEngine.js + utils/nextTodo*.js.
import { useState } from 'react'
import { AlertOctagon, AlertTriangle, TrendingUp, ArrowUpCircle, RefreshCw } from 'lucide-react'
import { SegmentedControl, SectionCard, Button, KpiCard, SkeletonRows } from '../components/ui'
import { useTodoEngine } from './nexttodo/useTodoEngine'
import TodoItem from './nexttodo/TodoItem'
import RekapTab from './nexttodo/RekapTab'
import { countBySeverity, SEVERITY, TUNDA_ESKALASI, TUNDA_HARI } from '../utils/nextTodo'

const TABS = [
  { value: 'iklan', label: 'Iklan (GMV Max)' },
  { value: 'campaign', label: 'Campaign' },
  { value: 'produk', label: 'Produk/Toko' },
]
const PAGE_SIZE = 25

export default function NextTodoPage({ onNavigate }) {
  const eng = useTodoEngine({ buildDaily: true })
  const { gmv, lists, ready, access } = eng
  const [tab, setTab] = useState('iklan')
  const [sevFilter, setSevFilter] = useState(null)
  const [showAll, setShowAll] = useState(false)

  const isRekap = tab === 'rekap' && access.isOwner
  const current = isRekap ? [] : (lists[tab] || [])
  const counts = countBySeverity(current)
  const shown = sevFilter === 'escalated' ? current.filter(t => t.escalated)
    : sevFilter ? current.filter(t => t.severity === sevFilter) : current

  const pick = (v) => { setTab(v); setSevFilter(null); setShowAll(false) }
  const kpi = (key) => () => setSevFilter(f => (f === key ? null : key))
  const tabs = TABS.map(t => ({ ...t, count: lists[t.value].length }))
    .concat(access.isOwner ? [{ value: 'rekap', label: 'Rekap' }] : [])

  const SUB = {
    iklan: `Dari Aksi Hari Ini AI Insight${gmv.periodName ? ` · ${gmv.periodName}` : ''}${gmv.freshness ? ` · data s/d ${gmv.freshness.label}` : ''}`,
    campaign: 'Dari Campaign Pricing: pendaftaran tertinggal, keputusan client baru, harga yang rugi',
    produk: 'Dari Kuadran Traffic (HT·LC, produk turun), Kalkulator (margin) & Performa Toko (pembatalan)',
  }

  return (
    <div className="px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <p className="text-sm text-ink-muted max-w-2xl">
          Tindakan paling penting di atas, urut dari tingkat bahaya lalu nilai yang dipertaruhkan.
          Selesai wajib pilih hasil; Tunda menyembunyikan {TUNDA_HARI} hari (tunda ke-{TUNDA_ESKALASI} naik ke Owner).
        </p>
        <Button size="sm" icon={RefreshCw} onClick={eng.reload}>Muat ulang</Button>
      </div>

      <SegmentedControl ariaLabel="Jenis to-do" value={isRekap ? 'rekap' : tab} onChange={pick} options={tabs} />

      {isRekap ? <RekapTab /> : <>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard icon={AlertOctagon} tone="red" label={SEVERITY.critical.label} value={counts.critical}
            sub={sevFilter === 'critical' ? 'difilter — klik lagi' : 'bocor / tertinggal sekarang'} onClick={kpi('critical')} />
          <KpiCard icon={AlertTriangle} tone="amber" label={SEVERITY.warning.label} value={counts.warning}
            sub={sevFilter === 'warning' ? 'difilter — klik lagi' : 'perlu ditindaklanjuti'} onClick={kpi('warning')} />
          <KpiCard icon={TrendingUp} tone="green" label={SEVERITY.growth.label} value={counts.growth}
            sub={sevFilter === 'growth' ? 'difilter — klik lagi' : 'uang yang belum diambil'} onClick={kpi('growth')} />
          <KpiCard icon={ArrowUpCircle} tone="violet" label="Naik ke Owner" value={counts.escalated}
            sub={sevFilter === 'escalated' ? 'difilter — klik lagi' : `ditunda ${TUNDA_ESKALASI}×`} onClick={kpi('escalated')} />
        </div>

        {eng.stateErr && (
          <p className="text-xs tone-amber rounded-lg px-3 py-2">Keadaan tunda/selesai belum termuat: {eng.stateErr}</p>
        )}
        {tab !== 'iklan' && eng.campErr && (
          <p className="text-xs tone-red rounded-lg px-3 py-2">Gagal memuat campaign/produk. Coba muat ulang.</p>
        )}
        {tab === 'produk' && eng.storeErr && (
          <div className="flex items-center gap-3 flex-wrap text-xs tone-amber rounded-lg px-3 py-2">
            <span className="flex-1">Data toko gagal dimuat — to-do pembatalan belum dihitung. Datanya tidak hilang.</span>
            <Button size="sm" onClick={eng.reload}>Coba lagi</Button>
          </div>
        )}

        <SectionCard flush
          title={tab === 'iklan' ? 'To-do iklan GMV Max' : tab === 'campaign' ? 'To-do campaign' : 'To-do produk & toko'}
          subtitle={SUB[tab]}
          right={sevFilter && <Button size="sm" variant="ghost" onClick={() => setSevFilter(null)}>Hapus filter</Button>}>
          {tab === 'iklan' && gmv.loadFailed ? (
            <div role="alert" className="flex items-center gap-3 flex-wrap px-5 pb-5 text-sm text-ink-faint">
              <span className="flex-1">Data iklan gagal dimuat, jadi to-do belum dihitung. Datanya tidak hilang.</span>
              <Button size="sm" onClick={gmv.retryLoad}>Coba lagi</Button>
            </div>
          ) : !ready[tab] ? (
            <div className="px-5 pb-5"><SkeletonRows rows={5} /></div>
          ) : shown.length === 0 ? (
            <p className="px-5 pb-6 pt-2 text-sm text-ink-faint">
              {tab === 'iklan' && !gmv.hasData ? 'Belum ada data GMV Max — import dulu di Import Data.'
                : sevFilter ? 'Tidak ada to-do di kelompok ini.' : 'Tidak ada to-do. Semua beres untuk saat ini.'}
            </p>
          ) : (
            <ul className="divide-y divide-line/10 border-t border-line/10">
              {(showAll ? shown : shown.slice(0, PAGE_SIZE)).map(t => (
                <TodoItem key={t.key} t={t} access={access} onAct={eng.act} onNavigate={onNavigate} />
              ))}
            </ul>
          )}
          {ready[tab] && !showAll && shown.length > PAGE_SIZE && (
            <div className="px-5 py-3 border-t border-line/10">
              <Button size="sm" variant="ghost" onClick={() => setShowAll(true)}>Tampilkan semua ({shown.length})</Button>
            </div>
          )}
        </SectionCard>
      </>}
    </div>
  )
}
