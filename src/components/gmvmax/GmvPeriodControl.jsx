// Kontrol periode GMV Max untuk kanan atas judul halaman (redesign Pikat
// Tahap 3) — menggantikan top-strip lama di GmvMaxModule. Isi sama: pemilih
// rentang, status "memuat data periode…", dan badge kesegaran data; plus baris
// "Perbandingan vs …" seperti di bawah pemilih periode Pikat.
// Harus dirender di dalam GmvMaxProvider; komponen ini sendiri yang memakai
// <HeaderSlot>, jadi cukup dipasang di mana saja dalam halaman.
import { Loader2 } from 'lucide-react'
import { useGmvMax } from '../../contexts/GmvMaxContext'
import DateRangePicker from './DateRangePicker'
import HeaderSlot from '../ui/HeaderSlot'

export default function GmvPeriodControl() {
  const { creativesLoading, freshness, prev } = useGmvMax()
  // Pemilih sederet tema/bahasa/lonceng; status di baris meta di bawahnya.
  return (
    <HeaderSlot meta={<>
      {creativesLoading ? (
        <span className="inline-flex items-center gap-1.5">
          <Loader2 className="w-3 h-3 animate-spin" /> memuat data periode…
        </span>
      ) : prev?.name && <span>Perbandingan vs {prev.name}</span>}
      {freshness && (
        <span
          className={freshness.stale
            ? 'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full tone-amber'
            : 'inline-flex items-center gap-1.5'}
          title="Snapshot harian ditulis worker ±07:30 WIB — data hari N muncul keesokan paginya. Daftar disegarkan otomatis saat tab kembali dibuka."
        >
          <span className={`w-1.5 h-1.5 rounded-full ${freshness.stale ? 'bg-amber-500' : 'bg-emerald-500'}`} />
          {freshness.stale
            ? `Data tertinggal ${freshness.behind} hari · terakhir ${freshness.label}`
            : `Data per ${freshness.label}${freshness.writtenLabel ? ` · ditulis ${freshness.writtenLabel}` : ''}`}
        </span>
      )}
    </>}>
      <DateRangePicker />
    </HeaderSlot>
  )
}
