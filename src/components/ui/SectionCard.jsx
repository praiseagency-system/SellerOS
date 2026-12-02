// Kartu seksi gaya Pikat: judul DI DALAM kartu (ikon biru + judul tebal +
// subjudul kecil) dan slot kanan untuk badge periode atau tombol.
// `flush` = isi tanpa padding (tabel selebar kartu); kepala tetap berpadding.
export default function SectionCard({
  icon: Icon, title, subtitle, right, children,
  flush = false, className = '', bodyClassName = '',
}) {
  const hasHead = title || right
  return (
    <section className={`bg-surface rounded-xl border border-line/10 shadow-card min-w-0 ${flush ? 'overflow-hidden' : 'px-5 py-4'} ${className}`}>
      {hasHead && (
        <div className={`flex items-start justify-between flex-wrap gap-3 ${flush ? 'px-5 pt-4 pb-3' : 'mb-3'}`}>
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm font-bold text-ink-strong flex items-center gap-1.5">
                {Icon && <Icon className="w-4 h-4 text-blue-500 flex-shrink-0" strokeWidth={2} aria-hidden="true" />}
                {title}
              </h2>
            )}
            {subtitle && <p className="text-xs text-ink-faint mt-0.5">{subtitle}</p>}
          </div>
          {right && <div className="flex items-center gap-2 flex-shrink-0">{right}</div>}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  )
}

// Chip periode kecil di pojok kanan kartu seksi ("September 2026").
export function PeriodChip({ children }) {
  return (
    <span className="text-xs text-ink-faint bg-surface2 px-2 py-0.5 rounded-full border border-line/10 whitespace-nowrap">
      {children}
    </span>
  )
}
