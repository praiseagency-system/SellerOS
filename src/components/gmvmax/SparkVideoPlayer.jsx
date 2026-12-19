// Putar video kode spark di dalam aplikasi (19 Des 2026).
// Embed TikTok menolak video ber-keranjang kuning (layar hitam di 00:00), jadi
// link MP4 diminta dari tt_video_info_get saat dibuka — lihat utils/sparkPlay.js.
// Link berumur ±24 jam: tidak disimpan, tiap buka minta yang segar.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Loader2, AlertCircle, ExternalLink } from 'lucide-react'
import { fetchSparkPlay } from '../../data/gmvmaxSpark'
import { tiktokVideoUrl } from './ui'

export default function SparkVideoPlayer({ authCode, videoId, account, title, onClose }) {
  const [state, setState] = useState({ loading: true, play: null, error: null })

  useEffect(() => {
    let batal = false
    fetchSparkPlay(authCode, videoId)
      .then(play => { if (!batal) setState({ loading: false, play, error: null }) })
      .catch(e => { if (!batal) setState({ loading: false, play: null, error: e.message || String(e) }) })
    return () => { batal = true }
  }, [authCode, videoId])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const link = tiktokVideoUrl(videoId, account)

  return createPortal(
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[80] flex items-center justify-center p-4" onClick={onClose}>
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

        <div className="relative bg-black aspect-[9/16] w-full">
          {state.loading && (
            <div className="absolute inset-0 flex items-center justify-center text-white/60">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          )}
          {state.play && (
            <video src={state.play.video_url} poster={state.play.poster_url || undefined}
              controls autoPlay playsInline className="absolute inset-0 w-full h-full object-contain" />
          )}
          {state.error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
              <AlertCircle className="w-6 h-6 text-red-300" />
              <p className="text-[12px] text-red-200 leading-snug">{state.error}</p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-4 py-2.5 text-[11px] text-ink-faint">
          <span>Diputar dari kode spark · tanpa mengikat</span>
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
