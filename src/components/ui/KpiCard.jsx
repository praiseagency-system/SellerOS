// Kartu KPI gaya Pikat (dashboard Affiliate OS): tile ikon berwarna di kiri,
// label → angka besar tebal → sub → delta ▲▼ di bawah.
//
// Delta bisa dua cara:
//   - otomatis dari `cur` + `prev` (+ `fmtDelta`, `goodDown`), atau
//   - `delta` = node siap pakai (mis. <Delta …/> dengan opsi khusus).
import { deltaInfo, fmtRpRingkas } from '../../utils/format'
import { toneClass } from './tones'

// Tile ikon persegi membulat (dipakai KpiCard, bisa juga dipakai mandiri).
export function IconTile({ icon: Icon, tone = 'blue', size = 'md', className = '' }) {
  const box = size === 'sm' ? 'w-7 h-7 rounded-md' : size === 'lg' ? 'w-11 h-11 rounded-xl' : 'w-9 h-9 rounded-lg'
  const ico = size === 'sm' ? 'w-3.5 h-3.5' : size === 'lg' ? 'w-5 h-5' : 'w-[18px] h-[18px]'
  return (
    <div className={`flex items-center justify-center flex-shrink-0 ${box} ${toneClass(tone)} ${className}`}>
      {Icon && <Icon className={ico} strokeWidth={2} aria-hidden="true" />}
    </div>
  )
}

// "▲ Rp 24,4 Jt (21,4%)" hijau/merah · "— Sama" abu. Tidak dirender bila
// salah satu nilai kosong. `percent=false` menyembunyikan persen.
export function Delta({ cur, prev, fmt = fmtRpRingkas, goodDown = false, percent = true, className = '' }) {
  const d = deltaInfo(cur, prev, { goodDown })
  if (!d) return null
  if (d.arah === 'sama') {
    return <p className={`text-2xs font-medium text-ink-faint leading-tight ${className}`}>— Sama</p>
  }
  return (
    <p className={`text-2xs font-semibold num leading-tight ${d.baik ? 'text-up' : 'text-down'} ${className}`}>
      <span aria-hidden="true">{d.arah === 'naik' ? '▲' : '▼'}</span>
      <span className="sr-only">{d.arah === 'naik' ? 'Naik' : 'Turun'}</span> {fmt(d.selisih)}
      {percent && d.persen != null && ` (${d.persen.toFixed(1).replace('.', ',')}%)`}
    </p>
  )
}

// `hero` = KPI utama halaman (mis. Total GMV): angka 32px dan kartu melebar
// dua kolom — satu titik fokus, bukan 8 kartu identik (audit UI 2026-12-20).
export default function KpiCard({
  icon, tone = 'blue', label, value, valueTitle, sub,
  cur, prev, fmtDelta, goodDown = false, delta,
  onClick, hero = false, className = '',
}) {
  const Wrap = onClick ? 'button' : 'div'
  return (
    <Wrap
      onClick={onClick}
      // < sm: tile ikon di atas teks (kartu 2 kolom di HP terlalu sempit untuk
      // ikon + angka sebaris — angka sempat terpotong di tengah).
      className={`bg-surface rounded-xl border border-line/10 shadow-card p-4 flex flex-col sm:flex-row gap-2 sm:gap-3 items-start text-left min-w-0 ${
        onClick ? 'hover-lift cursor-pointer' : ''
      } ${className}`}
    >
      {icon && <IconTile icon={icon} tone={tone} />}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-ink-muted leading-tight">{label}</p>
        {/* valueTitle: angka penuh sebagai tooltip saat `value` diringkas (Rp 12,3 Jt) */}
        {/* Angka tidak dipatahkan di tengah ("Rp 12,3 / Jt"); bila tak muat,
            dipotong dengan elipsis dan angka penuh tetap ada di tooltip. */}
        <p title={valueTitle ?? (typeof value === 'string' ? value : undefined)}
          className={`font-bold text-ink-strong mt-1 leading-tight num whitespace-nowrap truncate ${
            hero ? 'text-2xl sm:text-hero' : 'text-xl sm:text-2xl'
          }`}>{value}</p>
        {sub && <p className="text-xs text-ink-faint mt-0.5">{sub}</p>}
        <div className="mt-1 empty:hidden">
          {delta !== undefined
            ? delta
            : <Delta cur={cur} prev={prev} fmt={fmtDelta} goodDown={goodDown} />}
        </div>
      </div>
    </Wrap>
  )
}
