// Tabel video GMV Max — dipakai Video Overview & Video Check. Kolom standar +
// opsi kolom Aksi (teks rekomendasi), kolom EKSEKUSI (Boost/Exclude nyata, lewat
// prop `exec` — sengaja opt-in supaya modal Creator tetap murni baca), & Catatan.
import { useState } from 'react'
import { StickyNote } from 'lucide-react'
import { RoasBadge, StatusBadge, DeliveryBadge, VideoLabel, VideoIdLink, fmtRp, useSortableRows, SortTh } from './ui'
import { TableScroll, usePaged, Pager } from '../ui/DataTable'
import { STATUS_META } from '../../utils/gmvmaxClassify'
import { VideoExecCell } from './VideoExecActions'
import VideoThumb from './VideoThumb'
import TargetChooserRow from './TargetChooserRow'

// Rasio tonton video iklan (API: ad_video_view_rate_2s/6s/p25..p100), berskala
// PERSEN 0–100 apa adanya dari TikTok — sama dengan ProductDetailModal &
// CampaignStatusMatrix. Enam kolom angka (Opsi B, 14 Sep 2026), semua sortable.
const VIEW_RATE_COLS = [
  { key: 'vr2s', label: '2S' }, { key: 'vr6s', label: '6S' },
  { key: 'vr25', label: '25%' }, { key: 'vr50', label: '50%' },
  { key: 'vr75', label: '75%' }, { key: 'vr100', label: '100%' },
]
const pctRaw = (v, d = 1) => (v == null ? '—' : v.toFixed(d) + '%')
// 2s berskala persen: ≥30 = hook kuat (ambang yang sama dgn ProductDetailModal).
const hookTone = (h) => (h != null && h >= 30 ? 'text-emerald-500' : 'text-ink-muted')

const VIDEO_SORT = {
  cost: (v) => v.lifetime.cost,
  revenue: (v) => v.lifetime.revenue,
  roas: (v) => v.lifetime.roas,
  orders: (v) => v.lifetime.orders,
  ...Object.fromEntries(VIEW_RATE_COLS.map(c => [c.key, (v) => v.lifetime.funnel?.[c.key]])),
}

const ACTION_TEXT = {
  scale: 'Scale Budget — naikkan anggaran',
  active: 'Pertahankan',
  watch: 'Pantau / refresh kreatif',
  kill: 'Exclude — matikan iklan',
  inactive: '—',
}

export default function VideoTable({ videos, thresholds, notes = {}, onNote, productNames = {}, showAction = false, showHook = false, showStatus = true, showDelivery = false, showCampaign = false, showProduct = false, exec = null }) {
  const { sorted, sort, toggle } = useSortableRows(videos, VIDEO_SORT)
  // Pemilih sasaran dirender sebagai BARIS TABEL, bukan dropdown di dalam sel:
  // tabel ini hidup di dalam TableScroll yang ber-overflow, dan elemen absolut
  // di sana pasti terpotong. Pelajaran dari bug yang sama di jendela aksi.
  const [chooser, setChooser] = useState(null)   // { id, kind }
  // Urut dulu atas SELURUH video, baru dipotong per halaman — supaya
  // "ROAS tertinggi" tetap tertinggi dari semua baris, bukan dari yang tampil.
  const pg = usePaged(sorted)
  if (!videos.length) return <p className="text-sm text-ink-faint py-10 text-center">Tidak ada video yang cocok.</p>
  return (
    <div>
      <TableScroll stickyFirst>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-ink-faint border-b border-line/10">
            <th className="py-2.5 pr-3 font-medium">VIDEO</th>
            <th className="py-2.5 px-3 font-medium">VIDEO ID</th>
            {showDelivery && <th className="py-2.5 px-3 font-medium">STATUS</th>}
            {showStatus && <th className="py-2.5 px-3 font-medium">TIER</th>}
            {showCampaign && <th className="py-2.5 px-3 font-medium">KAMPANYE</th>}
            {showProduct && <th className="py-2.5 px-3 font-medium">PRODUK</th>}
            {showHook && <th className="py-2.5 px-3 font-medium">HOOK</th>}
            <SortTh label="COST" sortKey="cost" sort={sort} onSort={toggle} />
            <SortTh label="REVENUE" sortKey="revenue" sort={sort} onSort={toggle} />
            <SortTh label="ROAS" sortKey="roas" sort={sort} onSort={toggle} />
            <SortTh label="ORDERS" sortKey="orders" sort={sort} onSort={toggle} />
            {VIEW_RATE_COLS.map(c => (
              <SortTh key={c.key} label={c.label} sortKey={c.key} sort={sort} onSort={toggle} className="w-16" />
            ))}
            {showAction && <th className="py-2.5 px-3 font-medium">AKSI</th>}
            {exec && <th className="py-2.5 px-3 font-medium text-right">EKSEKUSI</th>}
            <th className="py-2.5 pl-3 font-medium text-center">CATATAN</th>
          </tr>
        </thead>
        <tbody>
          {pg.paged.map(v => {
            const note = notes[v.videoId]
            const baris = (
              <tr key={v.videoId} className="border-b border-line/5 hover:bg-fill/5">
                {/* Thumbnail dimuat MALAS (IntersectionObserver di dalam
                    VideoThumb): tabel ini rutin memuat ratusan baris, dan
                    meminta semuanya sekaligus berarti ratusan permintaan oEmbed
                    → 429 dan semua gambar gagal, termasuk yang sedang dilihat. */}
                <td className="py-2.5 pr-3 max-w-xs">
                  <div className="flex items-center gap-2.5">
                    <VideoThumb videoId={v.videoId} productId={v.productId} account={v.account} title={v.title} size="table" />
                    <div className="min-w-0"><VideoLabel title={v.title} account={v.account} videoId={v.videoId} compact /></div>
                  </div>
                </td>
                <td className="py-2.5 px-3"><VideoIdLink videoId={v.videoId} account={v.account} /></td>
                {showDelivery && <td className="py-2.5 px-3"><DeliveryBadge delivery={v.delivery} /></td>}
                {showStatus && <td className="py-2.5 px-3"><StatusBadge status={v.status} /></td>}
                {showCampaign && (
                  <td className="py-2.5 px-3 text-ink-muted max-w-[10rem]">
                    <span className="block truncate" title={v.campaign || ''}>{v.campaign || '—'}</span>
                  </td>
                )}
                {showProduct && (
                  <td className="py-2.5 px-3 text-ink-muted max-w-[12rem]">
                    {v.productId
                      ? <span className="block truncate" title={(productNames[v.productId] || '') + ' · ' + v.productId}>
                          {productNames[v.productId] || <span className="font-mono text-xs">{v.productId}</span>}
                        </span>
                      : '—'}
                  </td>
                )}
                {showHook && <td className="py-2.5 px-3 text-ink-muted capitalize">{v.hook}</td>}
                <td className="py-2.5 px-3 text-right text-ink-muted whitespace-nowrap">{fmtRp(v.lifetime.cost)}</td>
                <td className="py-2.5 px-3 text-right text-ink whitespace-nowrap">{fmtRp(v.lifetime.revenue)}</td>
                <td className="py-2.5 px-3 text-right"><RoasBadge roas={v.lifetime.roas} thresholds={thresholds} showLabel={false} /></td>
                <td className="py-2.5 px-3 text-right text-ink-muted">{v.lifetime.orders || 0}</td>
                {VIEW_RATE_COLS.map(c => (
                  <td key={c.key} className={`py-2.5 px-3 text-right tabular-nums whitespace-nowrap ${c.key === 'vr2s' ? hookTone(v.lifetime.funnel?.vr2s) : 'text-ink-muted'}`}>
                    {pctRaw(v.lifetime.funnel?.[c.key])}
                  </td>
                ))}
                {showAction && (
                  <td className="py-2.5 px-3">
                    <span className={`text-xs ${v.status === 'kill' ? 'text-red-500' : v.status === 'scale' ? 'text-emerald-500' : 'text-ink-muted'}`}>
                      {ACTION_TEXT[v.status] || STATUS_META[v.status]?.label}
                    </span>
                  </td>
                )}
                {exec && (
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <VideoExecCell video={v} resolve={exec.resolve} onBoost={exec.onBoost} onExclude={exec.onExclude}
                      anchorOf={exec.anchorOf}
                      onOpenChange={(k) => setChooser(k ? { id: v.videoId, kind: k } : null)} />
                  </td>
                )}
                <td className="py-2.5 pl-3 text-center">
                  <button onClick={() => onNote?.(v)}
                    className={`inline-flex ${note ? 'text-accent' : 'text-ink-faint hover:text-ink'}`}
                    title={note?.body || 'Tambah catatan'}>
                    <StickyNote className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            )
            // colSpan dihitung dari kolom yang benar-benar dirender.
            const kolom = 6 + [showDelivery, showStatus, showCampaign, showProduct, showHook, showAction, exec]
              .filter(Boolean).length - 1
            return [baris, chooser?.id === v.videoId && exec ? (
              <TargetChooserRow key={`${v.videoId}-pilih`} video={v} exec={exec} kind={chooser.kind}
                colSpan={kolom}
                onPick={(p) => {
                  setChooser(null)
                  ;(chooser.kind === 'BOOST' ? exec.onBoost : exec.onExclude)(v, p)
                }}
                onCancel={() => setChooser(null)} />
            ) : null]
          })}
        </tbody>
      </table>
      </TableScroll>
      <Pager {...pg} unit="video" />
    </div>
  )
}
