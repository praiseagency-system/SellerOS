import { toneClass } from './tones'

// Tombol gaya Pikat. Varian:
//   primary   — biru solid (aksi utama per halaman, maks. satu)
//   secondary — permukaan + garis tepi (Export CSV, Info Skor, filter)
//   ghost     — tanpa latar (aksi ringan di baris/toolbar)
//   soft      — latar nada tipis (`tone`), mis. tombol peringatan
//   danger    — merah tipis (hapus/keluar)
// `icon` di kiri, `iconOnly` untuk tombol persegi (wajib `aria-label`).
const VARIANT = {
  primary: 'bg-accent text-white hover:bg-accent-hover shadow-card',
  secondary: 'bg-surface text-ink border border-line/10 hover:bg-fill/5 hover:border-line/20',
  ghost: 'text-ink-muted hover:text-ink hover:bg-fill/5',
  danger: 'tone-red hover:brightness-110',
}

const SIZE = {
  sm: { box: 'h-8 px-3 text-xs gap-1.5', sq: 'w-8 h-8', ico: 'w-3.5 h-3.5' },
  md: { box: 'h-9 px-3.5 text-sm gap-2', sq: 'w-9 h-9', ico: 'w-4 h-4' },
}

export default function Button({
  variant = 'secondary', tone = 'blue', size = 'md',
  icon: Icon, iconOnly = false, type = 'button', className = '', children, ...rest
}) {
  const s = SIZE[size] || SIZE.md
  const look = variant === 'soft' ? `${toneClass(tone)} hover:brightness-110` : (VARIANT[variant] || VARIANT.secondary)
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center rounded-lg font-medium whitespace-nowrap transition-colors
        disabled:opacity-50 disabled:cursor-not-allowed ${iconOnly ? s.sq : s.box} ${look} ${className}`}
      {...rest}
    >
      {Icon && <Icon className={`${s.ico} flex-shrink-0`} aria-hidden="true" />}
      {!iconOnly && children}
    </button>
  )
}
