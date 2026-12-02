// Kepala halaman gaya Pikat: judul besar di dalam konten (bukan topbar),
// subjudul abu, dan kontrol di kanan atas (tema, bahasa, lonceng, periode).
// `meta` = satu baris kecil di bawah kontrol, mis. "Perbandingan vs Agustus 2026".
// `eyebrow` opsional untuk jejak lokasi (pengganti breadcrumb topbar).
export default function PageHeader({ title, subtitle, eyebrow, actions, meta, className = '' }) {
  return (
    <div className={`flex items-start justify-between flex-wrap gap-x-4 gap-y-3 ${className}`}>
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint mb-1 truncate">{eyebrow}</p>
        )}
        <h1 className="text-xl sm:text-2xl font-bold text-ink-strong tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-ink-faint mt-0.5">{subtitle}</p>}
      </div>
      {(actions || meta) && (
        <div className="flex flex-col items-end gap-1.5 ml-auto">
          {actions && <div className="flex items-center gap-2 flex-wrap justify-end">{actions}</div>}
          {meta && <span className="text-[11px] font-medium text-ink-faint px-1">{meta}</span>}
        </div>
      )}
    </div>
  )
}
