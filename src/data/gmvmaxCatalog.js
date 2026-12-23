// Katalog video GMV Max yang dibuka TikTok untuk toko ini: gambar sampul + link
// MP4. SATU permintaan per workspace dipakai semua thumbnail dan player.
//
// Dulu thumbnail diambil per video dari oEmbed publik; sejak Des 2026 oEmbed tak
// lagi mengirim `thumbnail_url` (juga nama akun), jadi semuanya kosong. URL di
// sini bertanda tangan ±24 jam — cukup di memori, jangan disimpan ke database.
import { useEffect, useState } from 'react'
import { postJson } from '../lib/apiClient'
import { getCurrentWorkspaceId } from '../utils/workspace'

const TTL_MS = 6 * 3600_000
const TTL_GAGAL_MS = 60_000 // TikTok belum tersambung / galat: jangan minta terus
const KOSONG = new Map()
const cache = new Map() // workspace → { at, ttl, videos: Map | null, janji }

const segar = (ws) => {
  const e = cache.get(ws)
  return e && Date.now() - e.at < e.ttl ? e : null
}

export function loadCatalog(ws = getCurrentWorkspaceId()) {
  if (!ws) return Promise.resolve(KOSONG)
  const ada = segar(ws)
  if (ada) return ada.janji
  const e = { at: Date.now(), ttl: TTL_MS, videos: null }
  e.janji = postJson('/api/gmvmax/tt-video', { workspace_id: ws, op: 'catalog' })
    .then(r => new Map((r.videos || []).map(v => [String(v.item_id), v])))
    .catch(() => { e.ttl = TTL_GAGAL_MS; return KOSONG })
    .then(videos => { e.videos = videos; return videos })
  cache.set(ws, e)
  return e.janji
}

export const catalogEntry = (videoId) => segar(getCurrentWorkspaceId())?.videos?.get(String(videoId)) || null

// Entri katalog satu video, atau null selama dimuat / memang tak ada.
export function useCatalogEntry(videoId) {
  const [, segarkan] = useState(0)
  useEffect(() => {
    let alive = true
    loadCatalog().then(() => { if (alive) segarkan(n => n + 1) })
    return () => { alive = false }
  }, [])
  return videoId ? catalogEntry(videoId) : null
}
