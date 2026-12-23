// Putar video di dalam aplikasi (19 Des 2026). Dengan `authCode`: dari kode spark
// itu. Tanpa `authCode`: dicari server dari ID video (api/_lib/gmvmaxPlay.js).
// Embed TikTok menolak video ber-keranjang kuning (layar hitam di 00:00), jadi
// link MP4 diminta dari tt_video_info_get saat dibuka — lihat utils/sparkPlay.js.
// Link berumur ±24 jam: tidak disimpan, tiap buka minta yang segar.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Loader2, AlertCircle, ExternalLink, Lock } from 'lucide-react'
import { fetchSparkPlay, fetchVideoPlay } from '../../data/gmvmaxSpark'
import { catalogEntry } from '../../data/gmvmaxCatalog'
import { tiktokVideoUrl } from './ui'

export default function SparkVideoPlayer({ authCode, videoId, productId, account, title, onClose }) {
  // Video yang ada di katalog langsung diputar tanpa menunggu server.
  const [katalog] = useState(() => (authCode ? null : catalogEntry(videoId)))
  const [state, setState] = useState({ loading: !katalog, play: katalog, error: null })
  const [cari, setCari] = useState(!katalog) // minta link ke server

  useEffect(() => {
    if (!cari) return undefined
    let batal = false
    const minta = authCode ? fetchSparkPlay(authCode, videoId) : fetchVideoPlay(videoId, productId)
    minta
      .then(play => { if (!batal) setState({ loading: false, play, error: null }) })
      .catch(e => { if (!batal) setState({ loading: false, play: null, error: e.message || String(e) }) })
    return () => { batal = true }
  }, [authCode, videoId, productId, cari])

  // Link katalog bisa kedaluwarsa di tab yang lama terbuka → minta yang segar sekali.
  const gagalPutar = () => {
    if (!cari) { setState({ loading: true, play: null, error: null }); setCari(true) }
    else setState({ loading: false, play: null, error: 'Video gagal dimuat. Coba lagi atau buka di TikTok.' })
  }

  useEffect(() => {
    // Fase capture di window: player bisa terbuka DI ATAS modal lain yang juga
    // mendengar Escape — satu tekan hanya boleh menutup yang teratas.
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const link = tiktokVideoUrl(videoId, account)

  return createPortal(
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[80] flex items-center justify-center p-4"
      role="dialog" aria-modal="true" aria-label="Putar video"
      onClick={e => { e.stopPropagation(); onClose() }}>
      <div className="glass-modal rounded-2xl w-full max-w-[380px] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="flex items-start gap-3 px-4 pt-3 pb-2">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-ink-strong truncate">@{account || '?'}</p>
            <p className="text-[11px] text-ink-faint truncate">{title || videoId}</p>
          </div>
          <button onClick={onClose} aria-label="Tutup" className="text-ink-muted hover:text-ink p-1 -m-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative bg-black aspect-[9/16] w-full max-h-[calc(100dvh-8rem)]">
          {state.loading && (
            <div className="absolute inset-0 flex items-center justify-center text-white/60">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          )}
          {state.play && (
            <video src={state.play.video_url} poster={state.play.poster_url || undefined}
              onError={gagalPutar}
              controls autoPlay playsInline className="absolute inset-0 w-full h-full object-contain" />
          )}
          {!state.loading && !state.play && !state.error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
              <Lock className="w-6 h-6 text-white/60" />
              <p className="text-[13px] font-semibold text-white">Belum bisa diputar di sini</p>
              <p className="text-[12px] text-white/70 leading-snug">TikTok baru membuka video ini setelah kreatornya memberi kode Spark. Sementara itu, tonton di TikTok.</p>
            </div>
          )}
          {state.error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
              <AlertCircle className="w-6 h-6 text-red-300" />
              <p className="text-[12px] text-red-200 leading-snug">{state.error}</p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-4 py-2.5 text-[11px] text-ink-faint">
          <span>{authCode ? 'Diputar dari kode spark · tanpa mengikat' : ''}</span>
          {link && (
            <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-300 hover:text-blue-200">
              Buka di TikTok <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
