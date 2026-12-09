// Perbandingan channel GMV Max (Video · Product card · Live) — dipakai langsung
// di Dashboard (digabung, tanpa halaman terpisah). Share bar + 3 kartu + tren
// harian stacked + tabel rincian. Channel dari rollupChannels (Live dipisah dari
// Card via sinyal campaign LIVE).
//
// Redesign Pikat Tahap 3 (2026-12-02): dibungkus SectionCard (judul di dalam
// kartu), kartu channel jadi sel bertile ikon dengan delta ▲▼, legenda bulat,
// warna grid/tooltip grafik ikut tema, header tabel HURUF BESAR. Angka sama.
import { TableScroll } from '../ui/DataTable'
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
} from 'recharts'
import { PlayCircle, LayoutGrid, Radio, Info, PieChart, BarChart3, Table2 } from 'lucide-react'
import { useGmvMax } from '../../contexts/GmvMaxContext'
import { fmtRp, fmtRpC, fmtRoasX } from './ui'
import { SectionCard, PeriodChip, IconTile, Delta } from '../ui'
import { fmtRpRingkas } from '../../utils/format'
import { fmtCompact } from '../../utils/quadrantUtils'

const n = (v) => (v || 0).toLocaleString('id-ID')
const CH = [
  { key: 'video', label: 'Video', icon: PlayCircle, hex: '#3b82f6', tone: 'blue', bar: 'bg-blue-500', note: 'per-video · per-produk' },
  { key: 'card', label: 'Product card', icon: LayoutGrid, hex: '#22c55e', tone: 'green', bar: 'bg-emerald-500', note: 'level-campaign · tanpa produk' },
  { key: 'live', label: 'Live', icon: Radio, hex: '#f97316', tone: 'orange', bar: 'bg-orange-500', note: 'agregat live · tanpa breakdown' },
]

// Warna grafik yang terbaca di dark & light (atribut SVG tak bisa CSS var).
// Sumbu Y tanpa "Rp" ("220,0 Jt") supaya label tak terlipat; tooltip tetap Rp penuh.
const GRID = '#8882'
const AXIS = '#8a8a93'
const TH = 'py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-faint text-right'

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {CH.map(c => (
        <span key={c.key} className="inline-flex items-center gap-2 text-xs font-medium text-ink">
          <span className="w-3 h-3 rounded-full" style={{ background: c.hex }} aria-hidden="true" />{c.label}
        </span>
      ))}
    </div>
  )
}

export default function ChannelBreakdown() {
  const { channels: ch, channelTrend, prev } = useGmvMax()
  const total = ch?.total || 0
  if (!total) return null
  const pct = (v) => (total > 0 ? (v / total) * 100 : 0)
  const trend = channelTrend.map(d => ({ ...d, name: d.date.slice(8) }))

  return (
    <div className="space-y-5">
      <SectionCard icon={PieChart} title="Channel · Video / Product card / Live"
        subtitle={`Total revenue ${fmtRp(total)}`}
        right={<PeriodChip>{CH.map(c => `${c.label} ${pct(ch[c.key].revenue).toFixed(0)}%`).join(' · ')}</PeriodChip>}
      >
        {/* Share bar */}
        <div className="flex h-3 rounded-full overflow-hidden bg-fill/6 mb-4" role="img"
          aria-label={CH.map(c => `${c.label} ${pct(ch[c.key].revenue).toFixed(0)}%`).join(', ')}>
          {CH.map(c => <div key={c.key} className={c.bar} style={{ width: `${pct(ch[c.key].revenue)}%` }} />)}
        </div>

        {/* 3 sel channel */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {CH.map(c => {
            const d = ch[c.key]
            return (
              <div key={c.key} className="rounded-xl bg-surface2 border border-line/10 p-4">
                <div className="flex items-start gap-3 mb-3">
                  <IconTile icon={c.icon} tone={c.tone} />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-ink-muted leading-tight">{c.label}</p>
                    <p className="text-lg font-bold text-ink-strong leading-tight tabular-nums mt-0.5" title={fmtRp(d.revenue)}>{fmtRpRingkas(d.revenue)}</p>
                    <Delta cur={d.revenue} prev={prev?.channels?.[c.key]?.revenue} fmt={fmtRpRingkas} className="mt-1" />
                  </div>
                  <span className="text-xs font-semibold text-blue-400 tabular-nums">{pct(d.revenue).toFixed(1)}%</span>
                </div>
                <div className="grid grid-cols-3 gap-1 text-center border-t border-line/10 pt-3">
                  <div><p className="text-[10px] uppercase tracking-wider text-ink-faint">ROAS</p><p className="text-sm font-semibold text-ink tabular-nums">{fmtRoasX(d.roas)}</p></div>
                  <div><p className="text-[10px] uppercase tracking-wider text-ink-faint">Orders</p><p className="text-sm font-semibold text-ink tabular-nums">{n(d.orders)}</p></div>
                  <div><p className="text-[10px] uppercase tracking-wider text-ink-faint">Cost</p><p className="text-sm font-semibold text-ink tabular-nums">{fmtRpC(d.cost)}</p></div>
                </div>
                <p className="text-[11px] text-ink-faint mt-2.5">{c.note}</p>
              </div>
            )
          })}
        </div>
      </SectionCard>

      {/* Tren harian stacked */}
      {trend.length > 1 && (
        <SectionCard icon={BarChart3} title="Tren revenue harian per channel" subtitle="Revenue per hari, ditumpuk per channel" right={<Legend />}>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={trend} margin={{ top: 4, left: 0, right: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={fmtCompact} tick={{ fontSize: 11, fill: AXIS }} axisLine={false} tickLine={false} width={66} />
              <Tooltip
                cursor={{ fill: 'rgb(var(--c-fill) / 0.05)' }}
                formatter={(v, key) => [fmtRp(v), CH.find(c => c.key === key)?.label || key]}
                labelFormatter={l => `Tgl ${l}`}
                contentStyle={{ background: 'rgb(var(--c-surface))', border: '1px solid rgb(var(--c-line) / 0.12)', borderRadius: 12, fontSize: 12, color: 'var(--c-ink)' }} />
              {CH.map(c => <Bar key={c.key} dataKey={c.key} stackId="ch" fill={c.hex} radius={c.key === 'live' ? [4, 4, 0, 0] : 0} />)}
            </BarChart>
          </ResponsiveContainer>
        </SectionCard>
      )}

      {/* Tabel rincian */}
      <SectionCard flush icon={Table2} title="Rincian per channel">
        <TableScroll>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-y border-line/10">
              <th className={`${TH} !text-left !pl-5`}>Channel</th>
              <th className={TH}>Revenue</th>
              <th className={TH}>Cost</th>
              <th className={TH}>ROAS</th>
              <th className={TH}>Orders</th>
              <th className={TH}>CPO</th>
              <th className={`${TH} !pr-5`}>Share</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/5">
            {CH.map(c => {
              const d = ch[c.key]
              return (
                <tr key={c.key} className="hover:bg-fill/3">
                  <td className="py-3 pl-5 pr-3 font-semibold text-ink-strong">
                    <span className="inline-flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full" style={{ background: c.hex }} />{c.label}</span>
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums font-semibold text-ink-strong">{fmtRp(d.revenue)}</td>
                  <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{fmtRp(d.cost)}</td>
                  <td className="py-3 px-3 text-right tabular-nums">{fmtRoasX(d.roas)}</td>
                  <td className="py-3 px-3 text-right tabular-nums">{n(d.orders)}</td>
                  <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{fmtRp(d.cpo)}</td>
                  <td className="py-3 pl-3 pr-5 text-right tabular-nums text-blue-400 font-semibold">{pct(d.revenue).toFixed(1)}%</td>
                </tr>
              )
            })}
            <tr className="font-semibold bg-fill/3">
              <td className="py-3 pl-5 pr-3 text-ink-strong">Total</td>
              <td className="py-3 px-3 text-right tabular-nums text-ink-strong">{fmtRp(total)}</td>
              <td className="py-3 px-3 text-right tabular-nums text-ink-muted">{fmtRp(ch.video.cost + ch.card.cost + ch.live.cost)}</td>
              <td className="py-3 px-3 text-right tabular-nums" colSpan={4}></td>
            </tr>
          </tbody>
        </table>
        </TableScroll>
        <p className="text-[11px] text-ink-faint px-5 py-3 border-t border-line/10 flex items-start gap-1.5 leading-relaxed">
          <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
          Live dipisah dari Card via sinyal campaign LIVE. Product card &amp; Live level-campaign (tanpa product_id) → tak muncul di Performa Produk; hanya Video yang ter-atribusi per-produk.
        </p>
      </SectionCard>
    </div>
  )
}
