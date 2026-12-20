// Halaman Video (gabungan Overview + Check lama) — daftar semua video dengan
// KPI, filter status + preset diagnostik ("Kandidat Scale"), kolom rekomendasi
// AKSI, Atur Threshold, dan Export CSV. Satu tempat untuk memantau & memutuskan.
import { useState, useMemo, useEffect, useCallback } from 'react'
import { Download, Search, Sliders, Clapperboard, Wallet, TrendingUp, Target, ShoppingCart, Rocket } from 'lucide-react'
import { useGmvMax } from '../../contexts/GmvMaxContext'
import { Pill, EmptyState, StatCard, DeltaBadge, fmtRpC, fmtRoasX } from '../../components/gmvmax/ui'
import VideoTable from '../../components/gmvmax/VideoTable'
import { NoteModal, ThresholdModal } from '../../components/gmvmax/modals'
import { exportVideosCsv } from '../../utils/gmvmaxCsv'
import { loadCampaignSettingsHistory, latestPerCampaign } from '../../data/gmvmaxCampaignSettings'
import { VideoBoostDialog, VideoExcludeDialog } from '../../components/gmvmax/VideoExecActions'
import BrandConsiderationPanel from '../../components/gmvmax/BrandConsiderationPanel'
import { brandCandidates } from '../../utils/brandConsideration'

// Segmen menggabungkan tier status (Scale/Watch/Kill) + preset diagnostik unik
// "Kandidat Scale" (ROAS tinggi tapi spend masih di bawah lantai — layak dites
// naik budget). Preset "Top"/"ROAS Rendah" lama = setara Scale/Kill.
const SEGMENTS = [
  { id: 'all', label: 'Semua', tone: 'blue' },
  { id: 'scale', label: 'Scale', tone: 'green' },
  { id: 'candidate', label: 'Kandidat Scale', tone: 'violet' },
  { id: 'watch', label: 'Watch / Potensi', tone: 'amber' },
  { id: 'kill', label: 'Kill', tone: 'red' },
  // Bukan tier penjualan: video yang kuat DITONTON (lihat utils/brandConsideration.js).
  { id: 'brand', label: 'Brand Consideration', tone: 'blue' },
]

const n = (v) => v.toLocaleString('id-ID')
const videoBase = (arr) => arr.filter(v => v.lifetime.cost > 0 || v.lifetime.revenue > 0)
// Kandidat Scale: ROAS ≥ ambang bagus tapi spend < lantai (belum diberi budget).
const isCandidate = (v, th) => (v.lifetime.roas ?? 0) >= th.roasGood && v.lifetime.cost > 0 && v.lifetime.cost < th.spendFloor

function sumVideos(arr) {
  const s = { video: arr.length, cost: 0, revenue: 0, orders: 0, roas: null, scale: 0, watch: 0, kill: 0 }
  for (const v of arr) {
    s.cost += v.lifetime.cost || 0
    s.revenue += v.lifetime.revenue || 0
    s.orders += v.lifetime.orders || 0
    if (v.status === 'scale') s.scale++
    else if (v.status === 'watch') s.watch++
    else if (v.status === 'kill') s.kill++
  }
  s.roas = s.cost > 0 ? s.revenue / s.cost : null
  return s
}

export default function OverviewPage({ onOpenUpload }) {
  const { videos, thresholds, notes, productNames, hasData, prev, periodName, range, creativesLoading } = useGmvMax()
  const [seg, setSeg] = useState('all')
  // Pencarian bisa di-seed drawer eksperimen ("Lihat di Performa Video"):
  // videoId dititip sekali lewat sessionStorage, langsung dihapus setelah dibaca.
  const [q, setQ] = useState(() => {
    try {
      const v = sessionStorage.getItem('gmvJumpVideo')
      if (v) { sessionStorage.removeItem('gmvJumpVideo'); return v }
    } catch { /* storage di-block — mulai kosong */ }
    return ''
  })
  const [statusFilter, setStatusFilter] = useState('all') // status pengiriman TikTok
  const [noteVideo, setNoteVideo] = useState(null)
  const [showThreshold, setShowThreshold] = useState(false)

  // Eksekusi (Boost/Exclude) butuh store_id + status ENABLE campaign — keduanya
  // hanya ada di campaign_settings, bukan di rollup video. Dimuat sekali di sini.
  const [cset, setCset] = useState(null)   // Map campaignId -> setting
  const [dialog, setDialog] = useState(null)   // { kind, video, placement, storeId }
  const [queuedMsg, setQueuedMsg] = useState(null)

  useEffect(() => {
    let alive = true
    loadCampaignSettingsHistory({ days: 30 })
      .then(rows => { if (alive) setCset(new Map(latestPerCampaign(rows).map(r => [r.campaign_id, r]))) })
      // Gagal memuat setting = kolom eksekusi tidak muncul sama sekali (cset tetap
      // null); halaman tetap terbaca sebagai alat pantau.
      .catch(() => {})
    return () => { alive = false }
  }, [])

  // Sasaran dianggap sah hanya bila settingnya ada, store_id-nya diketahui, dan
  // campaign-nya ENABLE — API menolak aksi pada campaign nonaktif.
  const resolve = useCallback((placement) => {
    const c = cset?.get(placement.campaignId)
    if (!c || !c.store_id) return null
    if (String(c.operation_status || '').toUpperCase() !== 'ENABLE') return null
    return { storeId: c.store_id, campaignName: c.campaign_name || placement.campaignName }
  }, [cset])

  const exec = useMemo(() => (cset ? {
    resolve,
    productName: (spuId) => productNames?.[spuId] || spuId,
    onBoost: (video, placement) => setDialog({ kind: 'BOOST', video, placement, storeId: resolve(placement)?.storeId }),
    onExclude: (video, placement) => setDialog({ kind: 'EXCLUDE', video, placement }),
  } : null), [cset, resolve, productNames])

  const sum = useMemo(() => sumVideos(videoBase(videos)), [videos])
  const prevSum = useMemo(() => (prev ? sumVideos(videoBase(prev.videos)) : null), [prev])

  // Daftar status pengiriman yang benar-benar ada di data (untuk isi dropdown).
  const statusOptions = useMemo(
    () => [...new Set(videos.map(v => v.delivery).filter(Boolean))].sort(),
    [videos])

  const filtered = useMemo(() => {
    let list
    if (seg === 'candidate') {
      list = videos.filter(v => isCandidate(v, thresholds)).sort((a, b) => (b.lifetime.roas ?? 0) - (a.lifetime.roas ?? 0))
    } else {
      list = videoBase(videos)
      if (seg !== 'all') list = list.filter(v => v.status === seg)
      list = list.sort((a, b) => b.lifetime.revenue - a.lifetime.revenue)
    }
    if (statusFilter !== 'all') list = list.filter(v => v.delivery === statusFilter)
    if (q.trim()) {
      const s = q.toLowerCase()
      list = list.filter(v => (v.title || '').toLowerCase().includes(s)
        || (v.account || '').toLowerCase().includes(s) || (v.videoId || '').includes(s))
    }
    return list
  }, [videos, seg, q, statusFilter, thresholds])

  // Jumlah di pil (tanpa sinyal Pikat — panel menghitung ulang dengan interaksi organik).
  const brandCount = useMemo(() => brandCandidates(videos, { thresholds }).total, [videos, thresholds])

  if (!hasData) return <EmptyState title="Belum ada data" desc="Upload dulu di Input Data."
    action={<button onClick={onOpenUpload} className="px-4 py-2 rounded-lg bg-accent text-white text-sm font-medium">Upload Data</button>} />

  const counts = SEGMENTS.reduce((acc, s) => {
    acc[s.id] = s.id === 'all' ? videoBase(videos).length
      : s.id === 'candidate' ? videos.filter(v => isCandidate(v, thresholds)).length
      : s.id === 'brand' ? brandCount
      : videos.filter(v => v.status === s.id).length
    return acc
  }, {})

  return (
    <div className="px-4 sm:px-6 py-5 sm:py-6 space-y-4">
      {periodName && prev && (
        <p className="text-sm text-ink-muted -mb-1">{periodName} <span className="text-ink-faint">· vs {prev.name}</span></p>
      )}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard icon={Clapperboard} tone="blue" label="Total Video" value={n(sum.video)}
          delta={<DeltaBadge cur={sum.video} prev={prevSum?.video} />} />
        <StatCard icon={Wallet} tone="amber" label="Total Cost" value={fmtRpC(sum.cost)}
          delta={<DeltaBadge cur={sum.cost} prev={prevSum?.cost} fmt={fmtRpC} goodDown />} />
        <StatCard icon={TrendingUp} tone="green" label="Revenue (GMV)" value={fmtRpC(sum.revenue)}
          delta={<DeltaBadge cur={sum.revenue} prev={prevSum?.revenue} fmt={fmtRpC} />} />
        <StatCard icon={Target} tone="blue" label="ROAS" value={fmtRoasX(sum.roas)}
          delta={<DeltaBadge cur={sum.roas} prev={prevSum?.roas} fmt={(v) => v.toFixed(1) + 'x'} />} />
        <StatCard icon={ShoppingCart} tone="blue" label="Total Orders" value={n(sum.orders)}
          delta={<DeltaBadge cur={sum.orders} prev={prevSum?.orders} />} />
        <StatCard icon={Rocket} tone="green" label="Scale" value={n(sum.scale)} sub={`${n(sum.watch)} watch · ${n(sum.kill)} kill`}
          delta={<DeltaBadge cur={sum.scale} prev={prevSum?.scale} />} />
      </div>

      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div className="flex flex-wrap gap-1.5">
          {SEGMENTS.map(s => (
            <Pill key={s.id} active={seg === s.id} tone={s.tone} count={counts[s.id]} onClick={() => setSeg(s.id)}>{s.label}</Pill>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => setShowThreshold(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-ink-muted hover:bg-fill/5 border border-line/10">
            <Sliders className="w-4 h-4" /> Atur Threshold
          </button>
          <button onClick={() => exportVideosCsv(filtered)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-ink-muted hover:bg-fill/5 border border-line/10">
            <Download className="w-4 h-4" /> Export CSV
          </button>
        </div>
      </div>

      {seg === 'candidate' && (
        <p className="text-xs text-ink-faint -mt-1">
          ROAS tinggi tapi spend masih di bawah lantai ({fmtRpC(thresholds.spendFloor)}) — kandidat kuat untuk dinaikkan budget-nya.
        </p>
      )}

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-ink-faint absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cari video ID, judul, atau akun…"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-surface border border-line/10 text-sm text-ink" />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
          title="Filter status pengiriman"
          className="px-3 py-2.5 rounded-xl bg-surface border border-line/10 text-sm text-ink max-w-[12rem]">
          <option value="all">Semua status</option>
          {statusOptions.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {queuedMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-violet-500/25 bg-violet-500/5 px-3 py-2.5">
          <p className="text-xs text-violet-200 flex-1">{queuedMsg}</p>
          <button onClick={() => setQueuedMsg(null)} className="text-[11px] text-ink-faint hover:text-ink">tutup</button>
        </div>
      )}

      {seg === 'brand' ? (
        <BrandConsiderationPanel videos={videos} thresholds={thresholds} query={q} range={range} periodName={periodName} loading={creativesLoading} />
      ) : (
      <div className="bg-surface rounded-2xl border border-line/10 p-4 shadow-sm">
        <p className="text-xs text-ink-faint mb-2">{filtered.length} video</p>
        <VideoTable videos={filtered} thresholds={thresholds} notes={notes} productNames={productNames}
          onNote={setNoteVideo} showDelivery showStatus showCampaign showProduct showAction exec={exec} />
      </div>
      )}

      {noteVideo && <NoteModal video={noteVideo} onClose={() => setNoteVideo(null)} />}
      {showThreshold && <ThresholdModal onClose={() => setShowThreshold(false)} />}
      {dialog?.kind === 'BOOST' && (
        <VideoBoostDialog video={dialog.video} placement={dialog.placement} storeId={dialog.storeId}
          onClose={() => setDialog(null)} onQueued={setQueuedMsg} />
      )}
      {dialog?.kind === 'EXCLUDE' && (
        <VideoExcludeDialog video={dialog.video} placement={dialog.placement}
          onClose={() => setDialog(null)} onQueued={setQueuedMsg} />
      )}
    </div>
  )
}
