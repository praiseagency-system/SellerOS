// Placeholder berdenyut saat data dimuat (port Skeleton.tsx Pikat). Pengganti
// spinner layar kosong: bentuk halaman sudah terlihat selagi menunggu.
export function Skeleton({ className = '', style }) {
  return <div className={`rounded-lg bg-fill/6 animate-pulse ${className}`} style={style} aria-hidden="true" />
}

export function SkeletonKpi() {
  return (
    <div className="bg-surface rounded-xl border border-line/10 p-4 flex gap-3 items-start" aria-hidden="true">
      <Skeleton className="w-9 h-9 flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <Skeleton className="w-20 h-3 rounded mb-2" />
        <Skeleton className="w-28 h-5 rounded mb-2" />
        <Skeleton className="w-16 h-3 rounded" />
      </div>
    </div>
  )
}

const WIDTHS = ['w-8', 'w-32', 'w-24', 'w-20', 'w-16', 'w-12']

export function SkeletonRows({ rows = 6, cols = 5 }) {
  return (
    <div className="divide-y divide-line/5" role="status" aria-label="Memuat data">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4 px-5 py-3">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className={`h-4 rounded ${c === 1 ? 'flex-1 max-w-[16rem]' : WIDTHS[c % WIDTHS.length]}`} />
          ))}
        </div>
      ))}
    </div>
  )
}
