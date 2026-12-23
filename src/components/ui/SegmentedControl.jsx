// Pilihan bersebelahan gaya Pikat — satu gaya untuk semua "pilih satu":
//   size="sm" → pil kecil membulat penuh (EN/ID, tema gelap/terang)
//   size="md" → bar tab halaman (pengganti tab garis-bawah & tab pill campur)
// options: [{ value, label, icon?, count?, title? }]. Opsi tanpa label =
// ikon saja; beri `title` supaya tetap punya nama yang terbaca pembaca layar.
// Opsi aktif = permukaan terangkat netral (audit UI 2026-12-20), BUKAN isian
// aksen penuh: tombol primary biru per layar cukup satu, dan bar tab yang
// semuanya biru bersaing dengan aksi utama.
export default function SegmentedControl({ options, value, onChange, size = 'md', className = '', ariaLabel }) {
  const sm = size === 'sm'
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex items-center max-w-full overflow-x-auto seg-scroll ${
        sm
          ? 'rounded-full border border-line/10 bg-surface p-0.5 gap-0.5'
          : 'rounded-xl border border-line/10 bg-surface p-1 gap-1'
      } ${className}`}
    >
      {options.map((o) => {
        const active = o.value === value
        const Icon = o.icon
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={active}
            aria-label={o.label ? undefined : o.title}
            title={o.title}
            onClick={() => !active && onChange?.(o.value)}
            className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
              sm ? 'rounded-full px-2.5 py-1 text-xs font-semibold' : 'rounded-lg px-3 py-1.5 text-sm font-medium'
            } ${active ? 'bg-fill/10 text-ink-strong shadow-card ring-1 ring-inset ring-line/10' : 'text-ink-muted hover:text-ink hover:bg-fill/5'}`}
          >
            {Icon && <Icon className={sm ? 'w-3.5 h-3.5' : 'w-4 h-4'} aria-hidden="true" />}
            {o.label}
            {o.count != null && (
              <span className={`text-xs tabular-nums ${active ? 'text-ink-muted' : 'text-ink-faint'}`}>{o.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
