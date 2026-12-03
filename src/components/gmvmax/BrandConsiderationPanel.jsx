// Panel "Brand Consideration" di Performa Video: video yang kuat DITONTON
// (bertahan 6 detik, ditonton habis, CTR, interaksi organik Pikat) dibanding
// median toko — kandidat campaign awareness/consideration. Aturan: utils/brandConsideration.js.
import { useEffect, useMemo, useState } from 'react'
import { Copy, Check, Info } from 'lucide-react'
import { VideoLabel, fmtRp, fmtRoasX, tiktokVideoUrl } from './ui'
import { brandCandidates, engagementOf, BC_MIN_IMPRESSIONS } from '../../utils/brandConsideration'
import { listInbox } from '../../data/pikatSpark'

const pct = (x, d = 1) => (x == null ? '—' : `${x.toFixed(d).replace('.', ',')}%`)
const n = (x) => (x == null ? '—' : Math.round(x).toLocaleString('id-ID'))

export default function BrandConsiderationPanel({ videos, thresholds, query = '' }) {
  // Interaksi organik dari Pikat (opsional) — gagal/tak tersambung = sinyal itu dilewati.
  const [erMap, setErMap] = useState(() => new Map())
  useEffect(() => {
    let alive = true
    listInbox().then(rows => {
      if (!alive) return
      const m = new Map()
      for (const r of rows) { const e = engagementOf(r); if (e != null && !m.has(String(r.video_id))) m.set(String(r.video_id), e) }
      setErMap(m)
    }).catch(() => {})
    return () => { alive = false }
  }, [])

  const res = useMemo(() => brandCandidates(videos, { erByVideo: erMap, thresholds, limit: 100 }), [videos, erMap, thresholds])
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

  return (
    <div className="bg-surface rounded-2xl border border-line/10 p-4 shadow-sm space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="text-xs text-ink-faint max-w-3xl flex gap-2">
          <Info className="w-4 h-4 flex-shrink-0 text-blue-400" />
          <p>
            Video yang <b className="text-ink-muted">kuat ditonton</b> dibanding median toko — bukan yang ROAS-nya tinggi. Sinyal: bertahan 6 detik (median {pct(med.hold)}),
            ditonton habis (median {pct(med.done)}), CTR (median {med.ctr == null ? '—' : pct(med.ctr * 100, 2)})
            {med.er != null && <>, interaksi organik Pikat (median {pct(med.er * 100)})</>}. Hanya video ≥ {n(BC_MIN_IMPRESSIONS)} tayangan
            ({res.pool} video). Angka tak bisa menilai gaya konten — tinjau isinya sebelum dipakai.
          </p>
        </div>
        <button onClick={copyList} disabled={!shown.length}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-ink-muted hover:bg-fill/5 border border-line/10 disabled:opacity-40">
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? 'Tersalin' : `Salin daftar (${shown.length})`}
        </button>
      </div>

      {!shown.length ? (
        <p className="text-sm text-ink-faint py-4">
          {res.pool ? 'Belum ada video yang retensi tontonannya jelas di atas median di periode ini.' : `Belum ada video dengan ≥ ${n(BC_MIN_IMPRESSIONS)} tayangan di periode ini — pilih rentang tanggal yang lebih panjang.`}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-ink-faint border-b border-line/10 text-left">
                <th className="py-2 pr-3 font-semibold">Video</th>
                <th className="py-2 px-2 font-semibold text-right">Tayangan</th>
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
