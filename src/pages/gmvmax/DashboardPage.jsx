// Dashboard GMV Max — ringkasan performa (video-only), meniru layout Lacak:
// strip "Hari ini" + grafik tren + 3 kartu total + 3 kartu tier + 3 top-list.
//
// Redesign Pikat Tahap 3 (2026-12-02): kartu total & tier jadi KpiCard bertile
// ikon dengan delta ▲▼ ringkas; strip harian, top-list jadi SectionCard; daftar
// top bergaya "Top 10 Affiliate" Pikat (lencana peringkat + bar). Label periode
// pindah ke kanan atas judul (GmvPeriodControl). Data & animasi sorotan sama.
import { useState, useEffect } from 'react'
import { Wallet, TrendingUp, ShoppingCart, CalendarDays, CheckCircle2, MinusCircle, XCircle, Trophy } from 'lucide-react'
import { useGmvMax } from '../../contexts/GmvMaxContext'
import { fmtRp, fmtRpC, fmtRoasX, VideoLabel, EmptyState } from '../../components/gmvmax/ui'
import ChannelBreakdown from '../../components/gmvmax/ChannelBreakdown'
import { KpiCard, SectionCard, PeriodChip, Button } from '../../components/ui'
import { fmtRpRingkas, fmtAngka } from '../../utils/format'

export default function DashboardPage({ onOpenUpload }) {
  const { dashboard: d, typeTotals: tt, hasData, prev, dailyDelta: dd } = useGmvMax()
  if (!hasData) return <EmptyState title="Belum ada data GMV Max"
    desc="Upload file export creative TikTok Shop untuk mulai melacak performa."
    action={<Button variant="primary" onClick={onOpenUpload}>Upload Data</Button>} />

  const { tiers } = d
  const pt = prev?.typeTotals
  const brk = (get) => `Video ${fmtRpC(get(tt.video))} · Card ${fmtRpC(get(tt.card))}`
  return (
    <div className="px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      {dd && (dd.cost > 0 || dd.revenue > 0) && <DailyStrip dd={dd} />}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard icon={TrendingUp} tone="indigo" label="Total Revenue"
          value={fmtRpRingkas(tt.all.revenue)} valueTitle={fmtRp(tt.all.revenue)}
          cur={tt.all.revenue} prev={pt?.all.revenue} fmtDelta={fmtRpRingkas}
          sub={`ROAS ${fmtRoasX(tt.all.roas)} · ${brk(o => o.revenue)}`} />
        <KpiCard icon={Wallet} tone="pink" label="Total Cost"
          value={fmtRpRingkas(tt.all.cost)} valueTitle={fmtRp(tt.all.cost)}
          cur={tt.all.cost} prev={pt?.all.cost} fmtDelta={fmtRpRingkas} goodDown
          sub={brk(o => o.cost)} />
        <KpiCard icon={ShoppingCart} tone="orange" label="Total Orders"
          value={fmtAngka(tt.all.orders)}
          cur={tt.all.orders} prev={pt?.all.orders} fmtDelta={fmtAngka}
          sub={`Video ${fmtAngka(tt.video.orders)} · Card ${fmtAngka(tt.card.orders)}`} />
      </div>

      <ChannelBreakdown />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard icon={CheckCircle2} tone="green" label="Bagus (Tinggi)"
          value={`${fmtAngka(tiers.bagus.count)} video`}
          sub={`ROAS agregat ${fmtRoasX(tiers.bagus.roas)}${d.totals.potensiCount ? ` · ${d.totals.potensiCount} di antaranya "Potensi" (spend receh)` : ''}`} />
        <KpiCard icon={MinusCircle} tone="amber" label="Sedang"
          value={`${fmtAngka(tiers.sedang.count)} video`}
          sub={`ROAS agregat ${fmtRoasX(tiers.sedang.roas)}`} />
        <KpiCard icon={XCircle} tone="red" label="Buruk (Rendah)"
          value={`${fmtAngka(tiers.buruk.count)} video`}
          sub={`ROAS agregat ${fmtRoasX(tiers.buruk.roas)}`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <TopList tone="green" title="Top Bagus" items={tiers.bagus.top} />
        <TopList tone="amber" title="Top Sedang" items={tiers.sedang.top} />
        <TopList tone="red" title="Buruk Terburuk" items={tiers.buruk.top} />
      </div>
    </div>
  )
}

// Strip angka incremental "hari ini" (selisih snapshot terpilih − sebelumnya).
function DailyStrip({ dd }) {
  const neg = v => v < 0
  return (
    <SectionCard icon={CalendarDays}
      title={dd.firstOfMonth ? `${dd.windowLabel} · sejak awal bulan` : dd.windowLabel}
      right={<PeriodChip>{!dd.firstOfMonth && dd.prevName ? `${dd.label} vs ${dd.prevName}` : `s/d ${dd.label}`}</PeriodChip>}
    >
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Cell label="Revenue" value={fmtRp(dd.revenue)} tone={neg(dd.revenue) ? 'red' : 'green'} />
        <Cell label="Cost" value={fmtRp(dd.cost)} tone="red" />
        <Cell label="Orders" value={dd.orders.toLocaleString('id-ID')} tone="violet" />
        <Cell label="ROAS" value={fmtRoasX(dd.roas)} tone={dd.roas == null ? 'muted' : 'ink'} />
      </div>
    </SectionCard>
  )
}
const CELL_TONE = { green: 'text-up', red: 'text-down', violet: 'text-violet-400', ink: 'text-ink-strong', muted: 'text-ink-faint' }
// Sel gaya "Financial Overview" Pikat: permukaan bertingkat, label kecil, angka tebal.
function Cell({ label, value, tone = 'ink' }) {
  return (
    <div className="rounded-xl bg-surface2 border border-line/10 p-3">
      <p className="text-xs text-ink-muted mb-1">{label}</p>
      <p className={`text-base font-bold tabular-nums ${CELL_TONE[tone]}`}>{value}</p>
    </div>
  )
}

const LIST_TONE = {
  green: { text: 'text-emerald-500', bar: 'bg-emerald-500', icon: 'text-emerald-500' },
  amber: { text: 'text-amber-500', bar: 'bg-amber-500', icon: 'text-amber-500' },
  red: { text: 'text-red-500', bar: 'bg-red-500', icon: 'text-red-500' },
}
// Lencana peringkat 1–3 gaya Top 10 Pikat (emas/perak/perunggu), sisanya abu.
const RANK = ['bg-amber-400 text-black', 'bg-gray-300 text-black', 'bg-orange-600 text-white']

// Top-list dengan animasi "spotlight" (opsi B, dipilih user 2026-07-12):
// posisi baris diam, sorotan biru bergilir tiap 1,6 dtk. Pause saat kursor di
// atas list, dan mati total bila user set prefers-reduced-motion.
function TopList({ tone, title, items }) {
  const [spot, setSpot] = useState(0)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (paused || items.length < 2) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = setInterval(() => setSpot(s => (s + 1) % items.length), 1600)
    return () => clearInterval(id)
  }, [items.length, paused])
  const t = LIST_TONE[tone]
  // Bar = revenue relatif terhadap baris terbesar di daftar ini.
  const maxRev = Math.max(0, ...items.map(v => v.lifetime.revenue || 0))
  return (
    <SectionCard icon={Trophy} title={<span className={t.text}>{title}</span>}
      right={items.length > 0 && <PeriodChip>{items.length} video</PeriodChip>}>
      {items.length === 0 ? (
        <p className="text-sm text-ink-faint py-4 text-center">Tidak ada</p>
      ) : (
        <ol className="space-y-1" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
          {items.map((v, i) => (
            <li key={v.videoId}
              className={`flex items-center gap-3 rounded-lg px-2 py-2 transition-[background-color,opacity] duration-500 ${
                i === spot && !paused ? 'bg-accent/15 opacity-100' : 'opacity-70 hover:opacity-100'
              }`}>
              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0 ${
                RANK[i] || 'bg-fill/8 text-ink-muted'}`}>{i + 1}</span>
              <div className="flex-1 min-w-0">
                <VideoLabel title={v.title} account={v.account} videoId={v.videoId} compact linkVideo />
                <div className="h-1 rounded-full bg-fill/8 mt-1.5">
                  <div className={`h-full rounded-full ${t.bar}`}
                    style={{ width: `${maxRev > 0 ? Math.max(4, ((v.lifetime.revenue || 0) / maxRev) * 100) : 0}%` }} />
                </div>
              </div>
              <div className="text-right flex-shrink-0">
                <p className="text-sm font-bold text-ink-strong tabular-nums">{fmtRoasX(v.lifetime.roas)}</p>
                <p className="text-xs text-ink-faint tabular-nums" title={fmtRp(v.lifetime.revenue)}>{fmtRpRingkas(v.lifetime.revenue)}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </SectionCard>
  )
}
