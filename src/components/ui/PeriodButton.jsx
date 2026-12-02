import { Calendar, ChevronDown } from 'lucide-react'

// Tombol pemicu periode gaya Pikat (kartu kanan atas): ikon kalender, label
// mode kecil ("BULANAN") di atas nilai tebal ("September 2026"), chevron.
// Hanya KULIT — logika pilih periode tetap di picker masing-masing halaman
// (MonthPicker, date range GMV Max, Lifetime Performa Toko); bungkus tombol
// ini dengan dropdown-nya. `open` memutar chevron dan menyalakan garis tepi.
export default function PeriodButton({ label, value, open = false, icon: Icon = Calendar, className = '', ...rest }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      className={`inline-flex items-center gap-3 rounded-xl border bg-surface px-3.5 py-2 text-left transition-colors shadow-card ${
        open ? 'border-accent/50' : 'border-line/10 hover:border-line/25'
      } ${className}`}
      {...rest}
    >
      <Icon className="w-4 h-4 text-ink-muted flex-shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        {label &&<span className="block text-[10px] font-semibold uppercase tracking-wider text-ink-faint leading-tight">{label}</span>}
        <span className="block text-sm font-bold text-ink-strong leading-tight truncate">{value}</span>
      </span>
      <ChevronDown className={`w-4 h-4 text-ink-muted flex-shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
    </button>
  )
}
