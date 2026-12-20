import { useState } from 'react'
import { Megaphone, Target, HeartPulse, Info } from 'lucide-react'
import { fmtRp, fmtPersen, fmtDesimal } from '../utils/format'

const fmt = fmtRp
const r1 = n => Math.round(n * 10) / 10
const x1 = n => `${fmtDesimal(n, 1)}×`

// Palet status (audit UI 2026-12-20): dulu 5 warna + glow sendiri (sistem
// warna keempat di app). Kini tiga token semantik — danger (rugi/BEP),
// warning (tipis), success (sehat ke atas) — tanpa glow. Level tetap
// dibedakan oleh label & angka, bukan oleh hue.
const C = {
  danger:  { text: 'text-danger',  bg: 'bg-danger/10',  soft: 'bg-danger/5',  border: 'border-danger/30',  dot: 'bg-danger' },
  warning: { text: 'text-warning-fg', bg: 'bg-warning/10', soft: 'bg-warning/5', border: 'border-warning/30', dot: 'bg-warning' },
  success: { text: 'text-success', bg: 'bg-success/10', soft: 'bg-success/5', border: 'border-success/30', dot: 'bg-success' },
}

const LEVELS = [
  { key: 'rugi',       label: 'Rugi',       mult: 1.0, color: 'danger',  desc: 'Break Even Point — di bawah ini iklan bikin rugi.' },
  { key: 'aman',       label: 'Aman',       mult: 1.3, color: 'warning', desc: 'Masih menghasilkan profit meskipun performa iklan fluktuatif.' },
  { key: 'kompetitif', label: 'Kompetitif', mult: 1.7, color: 'success', desc: 'Ideal untuk bersaing di market.' },
  { key: 'scale',      label: 'Scale',      mult: 2.5, color: 'success', desc: 'Profit cukup besar untuk melakukan scaling.' },
  { key: 'dominasi',   label: 'Dominasi',   mult: 4.0, color: 'success', desc: 'Profit sangat sehat dan ruang scale masih besar.' },
]

function healthScore(margin) {
  if (margin < 20) return { status: 'Tidak Layak Iklan', color: 'danger',  note: 'Margin terlalu tipis untuk menanggung biaya iklan.' }
  if (margin < 30) return { status: 'Tipis',             color: 'warning', note: 'Bisa diiklankan, tapi ruang profit sempit.' }
  if (margin < 45) return { status: 'Sehat',             color: 'success', note: 'Margin sehat — aman untuk diiklankan.' }
  return                  { status: 'Sangat Sehat',      color: 'success', note: 'Margin sangat besar — ruang scaling luas.' }
}

// Tooltip info: bisa difokus keyboard (tabIndex) dan terbaca pembaca layar
// (aria-label), tidak hanya muncul saat hover mouse.
function Tip({ text }) {
  return (
    <span tabIndex={0} aria-label={text} className="group/tip relative inline-flex items-center align-middle rounded">
      <Info className="w-3 h-3 text-ink-faint hover:text-ink-muted cursor-help ml-1" aria-hidden="true" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 w-48 z-20
        rounded-lg bg-app border border-line/20 px-2.5 py-1.5 text-2xs leading-relaxed text-ink-muted
        opacity-0 group-hover/tip:opacity-100 group-focus/tip:opacity-100 transition-opacity shadow-xl">
        {text}
      </span>
    </span>
  )
}

export default function RoasIntelligence({ hargaJual, profit, margin, roasBep, showHealth = true }) {
  const [active, setActive] = useState('scale')

  const viable = roasBep != null && profit > 0
  const hs = healthScore(margin)
  const hsC = C[hs.color]

  const levels = viable
    ? LEVELS.map(l => {
        const target = r1(roasBep * l.mult)
        const biayaIklanMax = hargaJual / target
        const estProfit = profit - biayaIklanMax
        return { ...l, target, biayaIklanMax, estProfit }
      })
    : []

  const activeLevel = levels.find(l => l.key === active) || levels[0]

  return (
    <div className="bg-surface border border-line/8 rounded-2xl p-5 space-y-4">
      {/* Angka di sini berubah tiap ketikan di kalkulator. Dulu tiap nilai baru
          di-remount dengan animasi "pop" 280ms yang tak bisa disela — terasa
          bergetar saat mengetik. Kini angka diam; `.num` menjaga lebar digit. */}

      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg tone-accent flex items-center justify-center">
          <Target className="w-4 h-4" aria-hidden="true" />
        </div>
        <h3 className="text-sm font-semibold text-ink-strong">ROAS Intelligence</h3>
      </div>

      {/* Budget Iklan Maksimal + ROAS BEP */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-line/10 bg-fill/5 p-3.5">
          <div className="flex items-center text-xs text-ink-muted mb-1">
            <Megaphone className="w-3.5 h-3.5 mr-1.5 text-ink-muted" aria-hidden="true" />
            Budget Iklan Maksimal
            <Tip text="Biaya iklan maksimum per order yang masih membuat produk impas (= Profit Bersih)." />
          </div>
          <p className="text-xl font-bold text-ink-strong num">
            {viable ? fmt(profit) : '—'}
            <span className="text-xs font-normal text-ink-faint"> / order</span>
          </p>
        </div>

        <div className="rounded-xl border border-line/10 bg-fill/5 p-3.5">
          <div className="flex items-center text-xs text-ink-muted mb-1">
            <Target className="w-3.5 h-3.5 mr-1.5 text-ink-muted" aria-hidden="true" />
            ROAS BEP
            <Tip text="ROAS minimum (Harga Jual ÷ Profit Bersih) agar produk tidak rugi saat diiklankan." />
          </div>
          <p className="text-xl font-bold text-ink-strong num">
            {viable ? x1(roasBep) : '—'}
          </p>
        </div>
      </div>

      {!viable && (
        <div role="status" className="rounded-xl border border-danger/25 bg-danger/5 p-3 text-xs text-danger">
          Produk belum profit sebelum iklan — perbaiki harga/HPP/biaya dulu sebelum menghitung target ROAS.
        </div>
      )}

      {viable && (
        <>
          {/* Level ladder — 5 level (mobile: grid 2 kolom) */}
          <div>
            <p className="text-xs text-ink-faint mb-2">Target ROAS untuk scaling — klik untuk detail</p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {levels.map(l => {
                const col = C[l.color]
                const on = l.key === active
                return (
                  <button
                    key={l.key}
                    onMouseEnter={() => setActive(l.key)}
                    onClick={() => setActive(l.key)}
                    aria-pressed={on}
                    className={`rounded-xl border p-2.5 text-left transition-colors ${
                      on ? `${col.bg} ${col.border}` : 'bg-fill/5 border-line/8 hover:border-line/20'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className={`w-1.5 h-1.5 rounded-full ${col.dot}`} aria-hidden="true" />
                      <span className={`text-2xs font-semibold ${on ? col.text : 'text-ink-muted'}`}>{l.label}</span>
                    </div>
                    <p className={`text-base font-bold num ${on ? col.text : 'text-ink-strong'}`}>
                      {x1(l.target)}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Detail Analysis */}
          {activeLevel && (
            <div className={`rounded-xl border ${C[activeLevel.color].border} ${C[activeLevel.color].soft} p-4 space-y-3`}>
              <div className="flex items-center justify-between">
                <p className={`text-sm font-bold ${C[activeLevel.color].text}`}>ROAS {activeLevel.label}</p>
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${C[activeLevel.color].bg} ${C[activeLevel.color].text}`}>
                  Target {x1(activeLevel.target)}
                </span>
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">{activeLevel.desc}</p>

              <div className="space-y-2 pt-1">
                <div className="flex justify-between items-baseline text-sm">
                  <span className="text-ink-muted">Biaya Iklan Maksimal</span>
                  <span className="font-semibold text-ink-strong num">{fmt(activeLevel.biayaIklanMax)}</span>
                </div>
                <p className="text-2xs text-ink-faint -mt-1 num">
                  {fmt(hargaJual)} ÷ {fmtDesimal(activeLevel.target, 1)} per order
                </p>

                <div className="flex justify-between items-baseline text-sm border-t border-line/8 pt-2">
                  <span className="text-ink-muted">Estimasi Profit Setelah Iklan</span>
                  <span className={`font-bold num ${activeLevel.estProfit >= 0 ? 'text-success' : 'text-danger'}`}>
                    {fmt(activeLevel.estProfit)}
                  </span>
                </div>
                <p className="text-2xs text-ink-faint -mt-1 num">
                  {fmt(profit)} − {fmt(activeLevel.biayaIklanMax)} per order
                </p>
              </div>
            </div>
          )}
        </>
      )}

      {/* Product Health Score */}
      {showHealth && (
        <div className={`rounded-xl border ${hsC.border} ${hsC.soft} p-3.5 flex items-center justify-between`}>
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-lg ${hsC.bg} flex items-center justify-center`}>
              <HeartPulse className={`w-4 h-4 ${hsC.text}`} aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center text-xs text-ink-muted">
                Product Health Score
                <Tip text="Status kelayakan iklan berdasarkan Margin Bersih produk." />
              </div>
              <p className="text-2xs text-ink-faint mt-0.5">{hs.note}</p>
            </div>
          </div>
          <div className="text-right">
            <p className={`text-sm font-bold ${hsC.text}`}>{hs.status}</p>
            <p className="text-2xs text-ink-faint num">Margin {fmtPersen(margin)}</p>
          </div>
        </div>
      )}
    </div>
  )
}
