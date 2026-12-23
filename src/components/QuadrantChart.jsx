import { useMemo } from 'react'
import {
  ScatterChart, Scatter, XAxis, YAxis, CartesianGrid,
  Tooltip, ReferenceLine, ReferenceArea, ResponsiveContainer, Label,
} from 'recharts'
import { QUADRANT_CONFIG, fmtNum } from '../utils/quadrantUtils'
import { fmtDesimal, fmtRpRingkas, KOSONG } from '../utils/format'
import { useTheme } from '../contexts/ThemeContext'

const pct = (v) => (v == null ? KOSONG : `${fmtDesimal(v, 2)}%`)
// Ambang CR di label garis: 2 → "2", 0.75 → "0,75".
const fmtCr = (v) => (v == null ? KOSONG : v.toLocaleString('id-ID', { maximumFractionDigits: 2 }))
// Ukuran titik ∝ GMV (akar, supaya luas lingkaran yang sebanding): produk
// besar langsung terlihat di peta. r 4–11px; tanpa GMV → 4px.
const R_MIN = 4
const R_MAX = 11

function CustomTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const p = payload[0]?.payload
  if (!p) return null
  const cfg = QUADRANT_CONFIG[p.quadrant]
  return (
    <div className="bg-surface2 border border-line/10 rounded-xl shadow-lg p-3 max-w-xs">
      <p className="text-xs font-semibold text-ink-strong leading-snug mb-2 line-clamp-2">
        {p.nama_produk}
      </p>
      <div className="space-y-1 text-xs text-ink-faint">
        <div className="flex justify-between gap-4">
          <span>Pengunjung</span>
          <span className="font-medium text-ink num">{fmtNum(p.pengunjung)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span>Konversi</span>
          <span className="font-medium text-ink num">{pct(p.conversion_rate)}</span>
        </div>
        {p.atc_rate != null && (
          <div className="flex justify-between gap-4">
            <span>ATC Rate</span>
            <span className="font-medium text-ink num">{pct(p.atc_rate)}</span>
          </div>
        )}
        {p.pesanan != null && (
          <div className="flex justify-between gap-4">
            <span>Pesanan</span>
            <span className="font-medium text-ink num">{fmtNum(p.pesanan)}</span>
          </div>
        )}
        {p.total_penjualan != null && (
          <div className="flex justify-between gap-4">
            <span>GMV</span>
            <span className="font-medium text-ink num">{fmtRpRingkas(p.total_penjualan)}</span>
          </div>
        )}
      </div>
      {cfg && (
        <div className="mt-2 pt-2 border-t border-line/10 text-xs">
          <span className={`font-semibold px-1.5 py-0.5 rounded-md ${cfg.tone}`}>Q{p.quadrant} · {cfg.short}</span>
        </div>
      )}
    </div>
  )
}

function CustomDot(props) {
  const { cx, cy, payload, maxGmv, ring } = props
  const cfg = QUADRANT_CONFIG[payload?.quadrant] || QUADRANT_CONFIG[4]
  const g = payload?.total_penjualan
  const r = maxGmv > 0 && g > 0 ? R_MIN + (R_MAX - R_MIN) * Math.sqrt(g / maxGmv) : R_MIN
  return (
    <circle
      cx={cx} cy={cy} r={r}
      fill={cfg.color}
      fillOpacity={0.75}
      stroke={ring}
      strokeWidth={1.5}
    />
  )
}

export default function QuadrantChart({ products, settings }) {
  const { trafficThreshold: tx, conversionThreshold: cy } = settings
  const { isDark } = useTheme()
  // Recharts tak bisa membaca token CSS, jadi warna sumbu/grid dipilih manual per tema.
  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'
  const axisColor = isDark ? '#94a3b8' : '#64748b'

  const { data, maxX, maxY, maxGmv } = useMemo(() => {
    const data = products.map(p => ({
      x: p.pengunjung,
      y: p.conversion_rate,
      ...p,
    }))
    const rawMaxX = Math.max(...data.map(d => d.x), tx * 2, 100)
    const maxX = Math.ceil(rawMaxX * 1.15 / 1000) * 1000
    const rawMaxY = Math.max(...data.map(d => d.y), cy * 2, 5)
    const maxY = Math.ceil(rawMaxY * 1.2)
    const maxGmv = Math.max(0, ...data.map(d => d.total_penjualan ?? 0))
    return { data, maxX, maxY, maxGmv }
  }, [products, tx, cy])

  return (
    <div>
      <h3 className="font-semibold text-ink-strong mb-4 text-sm">Peta Kuadran Produk</h3>
      <ResponsiveContainer width="100%" height={460}>
        <ScatterChart margin={{ top: 20, right: 30, bottom: 40, left: 20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />

          {/* Quadrant backgrounds */}
          <ReferenceArea x1={0} x2={tx} y1={cy} y2={maxY}
            fill={QUADRANT_CONFIG[2].fill}
            label={{ value: `Q2 · ${QUADRANT_CONFIG[2].short}`, position: 'insideTopLeft', fontSize: 11, fontWeight: 600, fill: axisColor }} />
          <ReferenceArea x1={tx} x2={maxX} y1={cy} y2={maxY}
            fill={QUADRANT_CONFIG[1].fill}
            label={{ value: `Q1 · ${QUADRANT_CONFIG[1].short}`, position: 'insideTopRight', fontSize: 11, fontWeight: 600, fill: axisColor }} />
          <ReferenceArea x1={0} x2={tx} y1={0} y2={cy}
            fill={QUADRANT_CONFIG[4].fill}
            label={{ value: `Q4 · ${QUADRANT_CONFIG[4].short}`, position: 'insideBottomLeft', fontSize: 11, fontWeight: 600, fill: axisColor }} />
          <ReferenceArea x1={tx} x2={maxX} y1={0} y2={cy}
            fill={QUADRANT_CONFIG[3].fill}
            label={{ value: `Q3 · ${QUADRANT_CONFIG[3].short}`, position: 'insideBottomRight', fontSize: 11, fontWeight: 600, fill: axisColor }} />

          {/* Threshold lines */}
          <ReferenceLine x={tx} stroke={axisColor} strokeDasharray="6 3" strokeWidth={1.5}>
            <Label
              value={`Ambang ${fmtNum(tx)} pengunjung`}
              position="insideTopRight"
              style={{ fontSize: 11, fill: axisColor }}
              offset={6}
            />
          </ReferenceLine>
          <ReferenceLine y={cy} stroke={axisColor} strokeDasharray="6 3" strokeWidth={1.5}>
            <Label
              value={`Ambang ${fmtCr(cy)}% konversi`}
              // Kiri-atas garis: tak lagi bertumpuk dengan label ambang
              // traffic yang ada di kanan-atas.
              position="insideTopLeft"
              style={{ fontSize: 11, fill: axisColor }}
              offset={6}
            />
          </ReferenceLine>

          <XAxis
            type="number" dataKey="x"
            domain={[0, maxX]}
            tickCount={6}
            tickFormatter={v => fmtNum(v)}
            tick={{ fontSize: 11, fill: axisColor }}
            stroke={gridColor}
          >
            <Label
              value="Pengunjung (Traffic)"
              position="insideBottom"
              offset={-25}
              style={{ fontSize: 12, fill: axisColor }}
            />
          </XAxis>
          <YAxis
            type="number" dataKey="y"
            domain={[0, maxY]}
            tickFormatter={v => `${fmtCr(v)}%`}
            width={55}
            tick={{ fontSize: 11, fill: axisColor }}
            stroke={gridColor}
          >
            <Label
              value="Conversion Rate (%)"
              angle={-90}
              position="insideLeft"
              offset={15}
              style={{ fontSize: 12, fill: axisColor }}
            />
          </YAxis>

          <Tooltip content={<CustomTooltip />} cursor={{ strokeDasharray: '3 3' }} />

          <Scatter data={data} shape={<CustomDot maxGmv={maxGmv} ring={isDark ? '#1b1b1f' : '#ffffff'} />} />
        </ScatterChart>
      </ResponsiveContainer>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-2 justify-center">
        {[1, 2, 3, 4].map(q => (
          <div key={q} className="flex items-center gap-1.5" title={QUADRANT_CONFIG[q].desc}>
            <div className="w-3 h-3 rounded-full" style={{ background: QUADRANT_CONFIG[q].color }} aria-hidden="true" />
            <span className="text-xs text-ink-muted">Q{q} · {QUADRANT_CONFIG[q].short}</span>
          </div>
        ))}
        <span className="text-xs text-ink-faint">Ukuran titik = GMV</span>
      </div>
    </div>
  )
}
