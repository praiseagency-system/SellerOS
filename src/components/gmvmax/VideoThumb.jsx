// Thumbnail video TikTok untuk baris tabel & daftar aksi. Klik = putar.
//
// Gambarnya dari katalog bersama (data/gmvmaxCatalog.js): hanya video yang
// dibuka TikTok untuk toko ini yang punya sampul. Video lain menampilkan ikon
// putar polos — tetap bisa diklik.
//
// UKURAN DIKUNCI di semua keadaan. Kotak yang tumbuh saat gambar datang membuat
// baris melompat persis ketika jari hendak menekan tombol Exclude.
import { useState } from 'react'
import { Play } from 'lucide-react'
import { useCatalogEntry } from '../../data/gmvmaxCatalog'
import { tiktokVideoUrl } from './ui'
import SparkVideoPlayer from './SparkVideoPlayer'

const UKURAN = {
  row: 'w-12 h-[4.5rem]',   // daftar aksi (48×72) — cukup besar untuk mengenali wajah & produk
  table: 'w-9 h-[3.25rem]', // tabel Performa Video (36×52) — baris lebih padat
}

export default function VideoThumb({ videoId, productId, account, title, size = 'row', className = '' }) {
  const box = `${UKURAN[size] || UKURAN.row} rounded-lg border border-line/10 bg-surface2 overflow-hidden flex-none ${className}`
  const sampul = useCatalogEntry(videoId)?.poster_url
  const [rusak, setRusak] = useState(null) // URL sampul yang gagal dimuat
  const [putar, setPutar] = useState(false)

  if (!videoId) return <span className={box} aria-hidden="true" />

  // Klik biasa memutar di dalam aplikasi. Tetap <a> supaya Cmd/Ctrl/Shift+klik
  // dan klik tengah membuka TikTok seperti sebelumnya.
  const klik = (e) => {
    e.stopPropagation()
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    setPutar(true)
  }

  return (
    <>
    <a href={tiktokVideoUrl(videoId, account) || '#'} target="_blank" rel="noreferrer"
      title={title ? `Putar video — ${title}` : 'Putar video'} aria-label={`Putar video ${videoId}`}
      onClick={klik}
      className={`group/th relative block ${box}`}>
      {sampul && sampul !== rusak ? (
        <>
          <img src={sampul} alt="" loading="lazy" decoding="async" onError={() => setRusak(sampul)}
            className="w-full h-full object-cover" />
          <span className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover/th:bg-black/35 transition-colors">
            <Play className="w-3.5 h-3.5 text-white opacity-0 group-hover/th:opacity-100 transition-opacity" />
          </span>
        </>
      ) : (
        <span className="w-full h-full flex items-center justify-center">
          <Play className="w-3.5 h-3.5 text-ink-faint/60 group-hover/th:text-ink transition-colors" />
        </span>
      )}
    </a>
    {putar && <SparkVideoPlayer videoId={String(videoId)} productId={productId} account={account} title={title} onClose={() => setPutar(false)} />}
    </>
  )
}
