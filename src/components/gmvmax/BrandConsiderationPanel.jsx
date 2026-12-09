// Panel "Brand Consideration" di Performa Video: video yang kuat DITONTON
// (bertahan 6 detik, ditonton habis, CTR, interaksi organik Pikat) dibanding
// median toko — kandidat campaign awareness/consideration. Aturan: utils/brandConsideration.js.
import { useEffect, useMemo, useState } from 'react'
import { Copy, Check, Info } from 'lucide-react'
import { VideoLabel, fmtRp, fmtRoasX, tiktokVideoUrl } from './ui'
import { brandCandidates, engagementOf, BC_MIN_IMPRESSIONS } from '../../utils/brandConsideration'
import { listInbox } from '../../data/pikatSpark'
import { loadVideoStats } from '../../data/gmvmaxVideoMeta'
import { engagementFromStats } from '../../utils/tiktokStats'

const pct = (x, d = 1) => (x == null ? '—' : `${x.toFixed(d).replace('.', ',')}%`)
const n = (x) => (x == null ? '—' : Math.round(x).toLocaleString('id-ID'))

// Rentang di bawah ini terlalu pendek untuk menilai retensi dengan tenang.
const MIN_DAYS = 14
const daysOf = (r) => (r?.start && r?.end ? Math.round((Date.parse(`${r.end}T00:00:00Z`) - Date.parse(`${r.start}T00:00:00Z`)) / 86400000) + 1 : null)

// `range`/`periodName` = rentang tanggal halaman (GmvMaxContext): angka iklan
// (tayangan, retensi, CTR) dihitung HANYA dari snapshot di rentang itu.
export default function BrandConsiderationPanel({ videos, thresholds, query = '', range = null, periodName = '', loading = false }) {
  // Interaksi organik dari Pikat (opsional) — gagal/tak tersambung = sinyal itu dilewati.
  const [erMap, setErMap] = useState(() => new Map())
  const [viewsMap, setViewsMap] = useState(() => new Map())   // video → total views sejak upload (scrape terakhir Pikat)
  useEffect(() => {
    let alive = true
    listInbox().then(rows => {
      if (!alive) return
      const m = new Map(), vm = new Map()
      for (const r of rows) {
        const id = String(r.video_id)
        const e = engagementOf(r); if (e != null && !m.has(id)) m.set(id, e)
        const vw = Number(r.views); if (vw > 0 && !vm.has(id)) vm.set(id, vw)
      }
      setErMap(m); setViewsMap(vm)
    }).catch(() => {})
    return () => { alive = false }
  }, [])

  // Statistik TikTok dari pengambil harian (0074) — sumber views & interaksi
  // untuk video NON-Pikat (akun toko sendiri dsb.). Dimuat untuk video yang
  // tayangan iklannya cukup (kolam penilaian), sekali per daftar video.
  const [stats, setStats] = useState(() => new Map())
  const poolIds = useMemo(() => videos.filter(v => (v.lifetime?.impressions || 0) >= BC_MIN_IMPRESSIONS).map(v => String(v.videoId)).sort().join(','), [videos])
  useEffect(() => {
    if (!poolIds) return undefined
    let alive = true
    loadVideoStats(poolIds.split(',')).then(m => { if (alive) setStats(m) }).catch(() => {})
    return () => { alive = false }
  }, [poolIds])
  // Interaksi: Pikat dulu (kreator Pikat), lalu statistik TikTok.
  const erAll = useMemo(() => {
    const m = new Map(erMap)
    for (const [id, st] of stats) if (!m.has(id)) { const e = engagementFromStats(st); if (e != null) m.set(id, e) }
    return m
  }, [erMap, stats])
  // Total views sejak upload: statistik TikTok (lebih baru, semua video) lalu Pikat.
  const viewsOf = (id) => stats.get(id)?.views || viewsMap.get(id) || null
  const viewsSrc = (id) => (stats.get(id)?.views ? `TikTok · ${new Date(stats.get(id).fetchedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}` : viewsMap.get(id) ? 'Pikat' : '')

  const res = useMemo(() => brandCandidates(videos, { erByVideo: erAll, thresholds, limit: 100 }), [videos, erAll, thresholds])
  const shown = useMemo(() => {
    const s = query.trim().toLowerCase()
    return s ? res.items.filter(x => `${x.video.title} ${x.video.account} ${x.video.videoId}`.toLowerCase().includes(s)) : res.items
  }, [res, query])
  const [copied, setCopied] = useState(false)
  async function copyList() {
    const lines = shown.map(x => `@${x.video.account || '?'} — ${String(x.video.title || '').slice(0, 70)} — ${tiktokVideoUrl(x.video.videoId, x.video.account) || x.video.videoId} — ${x.reasons.join(', ')}`)
    try { await navigator.clipboard.writeText(lines.join('\n')); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch { /* clipboard ditolak */ }
  }
  const med = res.medians
  const days = daysOf(range)

  return (
    <div className="bg-surface rounded-2xl border border-line/10 p-4 shadow-sm space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="text-xs text-ink-faint max-w-3xl flex gap-2">
          <Info className="w-4 h-4 flex-shrink-0 text-blue-400" />
          <p>
            Video yang <b className="text-ink-muted">kuat ditonton</b> dibanding median toko — bukan yang ROAS-nya tinggi. Sinyal: bertahan 6 detik (median {pct(med.hold)}),
            ditonton habis (median {pct(med.done)}), CTR (median {med.ctr == null ? '—' : pct(med.ctr * 100, 2)})
            {med.er != null && <>, interaksi organik Pikat (median {pct(med.er * 100)})</>}. Hanya video ≥ {n(BC_MIN_IMPRESSIONS)} tayangan produk di iklan
            pada rentang terpilih ({res.pool} video). Angka tak bisa menilai gaya konten — tinjau isinya sebelum dipakai.
          </p>
        </div>
        <button onClick={copyList} disabled={!shown.length}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-ink-muted hover:bg-fill/5 border border-line/10 disabled:opacity-40">
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? 'Tersalin' : `Salin daftar (${shown.length})`}
        </button>
      </div>

      {loading && (
        <p className="text-[11.5px] text-blue-300 bg-blue-500/10 rounded-lg px-3 py-2 flex items-center gap-2" role="status">
          <span className="w-3 h-3 border-2 border-blue-300 border-t-transparent rounded-full animate-spin" />
          Memuat data iklan untuk {periodName || 'rentang baru'}… angka di bawah masih dari rentang sebelumnya.
        </p>
      )}

      {days != null && days < MIN_DAYS && (
        <p className="text-[11.5px] text-amber-400 bg-amber-500/10 rounded-lg px-3 py-2">
          Rentang tanggal sekarang {periodName || `${days} hari`} ({days} hari) — tayangan produk & retensi iklan hanya dari {days} hari itu, jadi daftarnya belum stabil.
          Pilih rentang ≥ {MIN_DAYS} hari (mis. 30 hari) di pemilih tanggal kanan atas.
        </p>
      )}

      {!shown.length ? (
        <p className="text-sm text-ink-faint py-4">
          {res.pool ? 'Belum ada video yang retensi tontonannya jelas di atas median di periode ini.' : `Belum ada video dengan ≥ ${n(BC_MIN_IMPRESSIONS)} tayangan di periode ini — pilih rentang tanggal yang lebih panjang.`}
        </p>
      ) : (
        <div className={`overflow-x-auto transition-opacity ${loading ? 'opacity-40' : ''}`}>
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-ink-faint border-b border-line/10 text-left">
                <th className="py-2 pr-3 font-semibold">Video</th>
                <th className="py-2 px-2 font-semibold text-right" title={`Berapa kali KARTU PRODUK tampil di iklan GMV Max (product_impressions), dijumlah untuk ${periodName || 'rentang terpilih'}. Ini bukan jumlah views video iklan — angkanya jauh lebih kecil.`}>Tayangan produk<span className="block normal-case tracking-normal font-normal text-[10px]">di iklan · {periodName || 'rentang terpilih'}</span></th>
                <th className="py-2 px-2 font-semibold text-right" title="Total views video di TikTok SEJAK DIUNGGAH — bukan per rentang. Sumber: pengambil harian SellerOS (halaman publik TikTok), atau scrape Pikat untuk kreator Pikat. — = belum diambil (antre pengambil harian).">Total views<span className="block normal-case tracking-normal font-normal text-[10px]">sejak upload</span></th>
                <th className="py-2 px-2 font-semibold text-right">Bertahan 6 dtk</th>
                <th className="py-2 px-2 font-semibold text-right">Ditonton habis</th>
                <th className="py-2 px-2 font-semibold text-right">CTR</th>
                <th className="py-2 px-2 font-semibold text-right">Interaksi</th>
                <th className="py-2 px-2 font-semibold">Penjualan</th>
                <th className="py-2 pl-2 font-semibold">Kenapa cocok</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/5">
              {shown.map(x => (
                <tr key={x.video.videoId} className="align-top">
                  <td className="py-2 pr-3 max-w-[280px]"><VideoLabel title={x.video.title} account={x.video.account} videoId={x.video.videoId} compact linkVideo /></td>
                  <td className="py-2 px-2 text-right tabular-nums">{n(x.video.lifetime.impressions)}</td>
                  <td className="py-2 px-2 text-right tabular-nums" title={viewsSrc(String(x.video.videoId)) ? `sumber: ${viewsSrc(String(x.video.videoId))}` : 'belum diambil'}>{n(viewsOf(String(x.video.videoId)))}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{pct(x.hold)}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{pct(x.done)}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{x.ctr == null ? '—' : pct(x.ctr * 100, 2)}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{x.er == null ? '—' : pct(x.er * 100)}</td>
                  <td className="py-2 px-2 whitespace-nowrap">
                    {x.selling
                      ? <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">menjual · {fmtRoasX(x.video.lifetime.roas)}</span>
                      : <span className="text-[11px] px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300" title={x.video.lifetime.revenue ? `omzet ${fmtRp(x.video.lifetime.revenue)}` : 'belum ada omzet'}>belum menjual · cocok awareness</span>}
                  </td>
                  <td className="py-2 pl-2 text-xs text-ink-muted">{x.reasons.join(' · ') || 'di atas median secara keseluruhan'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
