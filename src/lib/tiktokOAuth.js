// Menyambungkan TikTok Marketing API resmi (developer app kita sendiri).
// Browser hanya mengantar ke halaman izin TikTok dan membawa pulang auth_code;
// penukaran dan penyimpanan token dikerjakan server (api/tiktok/token.js).
import { postJson } from './apiClient'
import { TIKTOK_APP_ID } from './tiktokApp'

// Satu-satunya origin yang terdaftar di My Apps → Advertiser redirect URLs.
// TikTok menolak origin lain dengan "redirect URI does not match", jadi alamat
// lama (seller-os-pink.vercel.app) dan preview dicegat lebih dulu.
export const CONNECT_ORIGIN = 'https://selleros.praiseagency.id'

// Path SATU segmen supaya aset relatif (vite base './') tetap resolve ke /assets.
const REDIRECT_URI = `${CONNECT_ORIGIN}/tiktok-callback`

export const canConnectHere = () => window.location.origin === CONNECT_ORIGIN

function randomState() {
  const a = new Uint8Array(24)
  crypto.getRandomValues(a)
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_')
}

export function startOfficialConnect(wsId) {
  const state = randomState()
  sessionStorage.setItem(SS_KEY, JSON.stringify({ state, wsId }))
  const p = new URLSearchParams({ app_id: TIKTOK_APP_ID, state, redirect_uri: REDIRECT_URI })
  window.location.assign(`https://business-api.tiktok.com/portal/auth?${p}`)
}

export const exchangeOfficialCode = ({ authCode, workspaceId }) =>
  postJson('/api/tiktok/token', { action: 'connect', auth_code: authCode, workspace_id: workspaceId })

export const disconnectTiktok = (workspaceId) =>
  postJson('/api/tiktok/token', { action: 'disconnect', workspace_id: workspaceId })

// Akun iklan yang diizinkan saat login → [{ advertiser_id, advertiser_name }]
export const fetchAdvertisers = async (workspaceId) =>
  (await postJson('/api/tiktok/advertisers', { workspace_id: workspaceId })).advertisers || []

// Toko di satu akun iklan → [{ store_id, store_name, available }]
export const fetchStores = async (workspaceId, advertiserId) =>
  (await postJson('/api/tiktok/advertisers', { workspace_id: workspaceId, advertiser_id: advertiserId })).stores || []

// Sesi sementara antara tombol Sambungkan → callback: { state, wsId }
const SS_KEY = 'tiktok_oauth'
export function readOAuthSession() { return JSON.parse(sessionStorage.getItem(SS_KEY) || 'null') }
export function clearOAuthSession() { sessionStorage.removeItem(SS_KEY) }
