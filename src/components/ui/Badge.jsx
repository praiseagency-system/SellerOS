import { toneClass } from './tones'

// Label kecil berwarna. `outline` = garis tepi warna-senada tanpa isian
// (gaya tag program di tabel Pikat). `dot` = titik status di depan teks.
export default function Badge({ tone = 'muted', outline = false, dot = false, size = 'sm', className = '', children, title }) {
  const pad = size === 'xs' ? 'px-1.5 py-px text-[10px]' : 'px-2 py-0.5 text-[11px]'
  const look = outline
    ? `${toneClass(tone)} !bg-transparent border border-current/30`
    : toneClass(tone)
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full font-semibold whitespace-nowrap leading-tight ${pad} ${look} ${className}`}>
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current flex-shrink-0" aria-hidden="true" />}
      {children}
    </span>
  )
}
