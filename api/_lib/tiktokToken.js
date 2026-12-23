// Penyelesai token TikTok di SISI SERVER.
//
// Sebelum ini browser membaca `access_token` & `refresh_token` dari
// `tiktok_connections` lalu mengirimnya sendiri ke setiap endpoint. RLS memang
// mencegah tenant lain membacanya, tapi tokennya tetap ada di memori tab,
// di payload tiap permintaan, dan di DevTools siapa pun yang membuka laptop itu.
// Sekarang browser cukup menyebut `workspace_id`; server yang mengambil token.
//
// Dua lapis izin, sengaja dipisah perannya:
//   1. KEPEMILIKAN diperiksa dengan JWT PEMANGGIL (RLS `workspaces` yang
//      memutuskan). Kalau workspace itu bukan miliknya, di sini sudah berhenti.
//   2. TOKEN dibaca dengan service_role — justru karena pemanggil TIDAK boleh
//      membacanya. Ini beda dengan verifikasi approval (yang cukup JWT
//      pemanggil): di sana kita membaca milik dia, di sini kita membaca yang
//      sengaja disembunyikan darinya.
// Urutan itu penting: service_role menembus semua RLS, jadi ia tak boleh
// dipakai sebelum kepemilikan terbukti.
import { selectAsUser, supabaseEnv, secretKeyDiagnosis } from './guard.js'
import { OFFICIAL_BASE_URL } from '../../src/gmvmax/providers/tiktokOfficial.mjs'
import { TIKTOK_APP_ID } from '../../src/lib/tiktokApp.js'

const TOKEN_ENDPOINT = 'https://business-api.tiktok.com/open_mcp/tt-ads-mcp-layer/oauth/token'
// Segarkan lebih awal: permintaan yang dimulai tepat sebelum kedaluwarsa bisa
// tiba di TikTok setelah lewat.
const REFRESH_MARGIN_MS = 5 * 60 * 1000

class TokenError extends Error {
  constructor(http, error, description) {
    super(description || error)
    this.http = http; this.error = error; this.description = description
  }
}
export const isTokenError = (e) => e instanceof TokenError

async function serviceRequest(path, init = {}) {
  const { url, secretKey } = supabaseEnv()
  if (!url || !secretKey) {
    const d = secretKeyDiagnosis()
    // Pesan dibuat menunjuk penyebabnya, bukan sekadar "belum tersedia":
    // salah scope, salah nama, dan salah project tampak sama dari luar.
    let sebab
    if (d.awalanViteBerbahaya.length) {
      sebab = `BAHAYA: ${d.awalanViteBerbahaya.join(', ')} berawalan VITE_ sehingga ikut terkirim ke browser. Hapus, lalu tambahkan tanpa awalan VITE_.`
    } else if (d.ditemukanTapiKosong.length) {
      sebab = `${d.ditemukanTapiKosong.join(', ')} ada tapi nilainya kosong.`
    } else if (!url) {
      sebab = 'Bahkan SUPABASE_URL tak terbaca — env tak sampai ke fungsi sama sekali.'
    } else {
      sebab = `Tak satu pun dari ${d.dicari.join(' / ')} terbaca. Cek: (1) Environment "Production" tercentang, (2) ejaan namanya, (3) project Vercel yang benar — lalu Redeploy.`
    }
    throw new TokenError(503, 'server_unconfigured', `Kunci server belum terbaca. ${sebab}`)
  }
  const r = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: secretKey,
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(init.headers || {}),
    },
  })
  if (!r.ok) {
    throw new TokenError(502, 'connection_lookup_failed', `PostgREST ${r.status}: ${(await r.text()).slice(0, 120)}`)
  }
  // PostgREST membalas badan KOSONG untuk `Prefer: return=minimal` — 204 pada
  // PATCH, tapi 201 pada POST. Mengandaikan "selain 204 pasti JSON" membuat
  // r.json() melempar "Unexpected end of JSON input" SETELAH datanya benar-benar
  // tersimpan, jadi kegagalan palsu yang menyesatkan. Baca sebagai teks dulu.
  const body = await r.text()
  return body.trim() ? JSON.parse(body) : null
}

// Lapis 1: benar-benar milik pemanggil? RLS `workspaces` yang menjawab.
async function assertOwnsWorkspace(userJwt, workspaceId) {
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId || '')) {
    throw new TokenError(400, 'invalid_request', 'workspace_id bukan UUID.')
  }
  let rows
  try {
    rows = await selectAsUser(userJwt, `workspaces?id=eq.${encodeURIComponent(workspaceId)}&select=id&limit=1`)
  } catch (e) {
    throw new TokenError(502, 'workspace_lookup_failed', String(e?.message || e))
  }
  // "Bukan milikmu" dan "tak ada" sengaja berjawaban sama.
  if (!Array.isArray(rows) || !rows[0]) {
    throw new TokenError(403, 'forbidden_workspace', 'Workspace ini bukan milik akunmu.')
  }
}

// Menyambung & memutus hanya untuk PEMILIK. Lapis 1 meloloskan semua anggota
// (RLS `workspaces` = is_ws_member), sedangkan penulisan di sini memakai
// service_role — tanpa cek ini Viewer pun bisa memutus koneksi toko.
async function assertIsOwner(userJwt, workspaceId) {
  await assertOwnsWorkspace(userJwt, workspaceId)
  let owner
  try {
    owner = await selectAsUser(userJwt, `rpc/is_ws_owner?ws=${encodeURIComponent(workspaceId)}`)
  } catch (e) {
    throw new TokenError(502, 'workspace_lookup_failed', String(e?.message || e))
  }
  if (owner !== true) throw new TokenError(403, 'owner_only', 'Hanya pemilik workspace yang bisa menyambungkan atau memutus TikTok.')
}

async function refreshToken(conn) {
  if (!conn.refresh_token) {
    throw new TokenError(401, 'reconnect_required',
      'Token kedaluwarsa dan tak ada refresh_token. Sambungkan ulang akun TikTok.')
  }
  const form = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: conn.refresh_token,
    ...(conn.client_id ? { client_id: conn.client_id } : {}),
  })
  const r = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form.toString(),
  })
  const text = await r.text()
  let j
  try { j = JSON.parse(text) } catch {
    throw new TokenError(502, 'refresh_failed', `Token endpoint balas non-JSON (${r.status}).`)
  }
  if (!r.ok || j.error || !j.access_token) {
    throw new TokenError(401, 'reconnect_required',
      j.error_description || j.error || `Perpanjangan token gagal (${r.status}). Sambungkan ulang akun TikTok.`)
  }

  const expiresAt = new Date(Date.now() + (Number(j.expires_in) || 0) * 1000).toISOString()
  await serviceRequest(`tiktok_connections?workspace_id=eq.${encodeURIComponent(conn.workspace_id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      access_token: j.access_token,
      // TikTok tak selalu memutar refresh_token; jangan hapus yang lama bila tak dikirim.
      ...(j.refresh_token ? { refresh_token: j.refresh_token } : {}),
      expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    }),
  })
  return { ...conn, access_token: j.access_token, refresh_token: j.refresh_token || conn.refresh_token, expires_at: expiresAt }
}

// Balik { access_token, advertiser_id, advertiser_name, expires_at, refreshed }.
export async function resolveConnection(userJwt, workspaceId, opts) {
  await assertOwnsWorkspace(userJwt, workspaceId)
  return resolveConnectionTrusted(workspaceId, opts)
}

// Sama seperti resolveConnection TANPA lapis 1 (kepemilikan). Hanya untuk
// pemanggil server yang workspace-nya sudah dibuktikan dengan cara lain —
// mis. permintaan Pikat yang tanda tangannya cocok dengan token sambungan
// workspace itu (api/pikat/play.js). Jangan pernah dipanggil dengan
// workspace_id kiriman browser.
export async function resolveConnectionTrusted(workspaceId, { mcpOnly = false } = {}) {
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId || '')) {
    throw new TokenError(400, 'invalid_request', 'workspace_id bukan UUID.')
  }
  const rows = await serviceRequest(
    `tiktok_connections?workspace_id=eq.${encodeURIComponent(workspaceId)}` +
    '&select=workspace_id,client_id,access_token,refresh_token,expires_at,advertiser_id,advertiser_name,store_id&limit=1'
  )
  const conn = Array.isArray(rows) ? rows[0] : null
  if (!conn) {
    throw new TokenError(404, 'not_connected', 'TikTok Ads belum tersambung untuk workspace ini.')
  }

  // API resmi aktif → pakai itu; tokennya tak kedaluwarsa, jadi tak ada refresh.
  // mcpOnly: cadangan daftar produk selama izin TikTok Shop app belum disetujui.
  const official = mcpOnly ? null : await activeOfficialToken(workspaceId)
  if (official) return { ...conn, access_token: official, expires_at: null, refreshed: false }

  const expiresMs = Date.parse(conn.expires_at || '') || 0
  const stale = !conn.access_token || expiresMs - Date.now() < REFRESH_MARGIN_MS
  if (stale) {
    try {
      return { ...await refreshToken(conn), refreshed: true }
    } catch (e) {
      // Toko yang masuk lewat API resmi memang tak punya token MCP; menyuruhnya
      // "sambungkan ulang" menyesatkan karena yang kurang adalah izin app.
      if (mcpOnly && e.error === 'reconnect_required') {
        throw new TokenError(409, 'product_permission_pending', 'Daftar produk belum bisa dibuka: izin TikTok Shop untuk aplikasi SellerOS masih menunggu persetujuan TikTok.')
      }
      throw e
    }
  }
  return { ...conn, refreshed: false }
}

// Token Marketing API resmi yang SUDAH diaktifkan → { token, advertiserIds } | null.
// Hanya "tabel belum ada" (migrasi 0076) yang dianggap belum tersambung; galat
// lain diteruskan agar aksi tak diam-diam pindah jalur.
async function activeOfficialToken(workspaceId) {
  let rows
  try {
    rows = await serviceRequest(`tiktok_api_connections?workspace_id=eq.${encodeURIComponent(workspaceId)}&is_active=is.true&select=access_token,advertiser_ids&limit=1`)
  } catch (e) {
    if (/PGRST205|42P01/.test(e.message)) return null
    throw e
  }
  const row = Array.isArray(rows) ? rows[0] : null
  return row ? { token: row.access_token, advertiserIds: row.advertiser_ids || [] } : null
}

// Tukar auth_code Marketing API → token jangka panjang, simpan, dan aktifkan.
// App secret hanya ada di env server. Token tak pernah dikirim ke browser.
export async function connectOfficialServerSide(userJwt, workspaceId, authCode) {
  await assertIsOwner(userJwt, workspaceId)
  const secret = process.env.TIKTOK_APP_SECRET
  if (!secret) throw new TokenError(503, 'server_unconfigured', 'TIKTOK_APP_SECRET belum diisi di Vercel.')
  const r = await fetch(`${OFFICIAL_BASE_URL}/oauth2/access_token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ app_id: TIKTOK_APP_ID, secret, auth_code: String(authCode) }),
  })
  let j
  try { j = JSON.parse(await r.text()) } catch { throw new TokenError(502, 'exchange_failed', `TikTok membalas non-JSON (${r.status}).`) }
  if (j.code !== 0 || !j.data?.access_token) throw new TokenError(400, 'exchange_failed', j.message || `Penukaran kode gagal (${j.code}).`)

  const ids = (j.data.advertiser_ids || []).map(String)
  // Login dengan akun yang salah itu mudah terjadi: tolak bila akun iklan
  // workspace ini tak ikut diizinkan, supaya datanya tak bertukar toko.
  const rows = await serviceRequest(`tiktok_connections?workspace_id=eq.${encodeURIComponent(workspaceId)}&select=advertiser_id&limit=1`)
  const need = rows?.[0]?.advertiser_id
  if (need && !ids.includes(String(need))) {
    throw new TokenError(409, 'advertiser_not_granted', `Akun iklan ${need} tidak ikut diizinkan. Ulangi, lalu centang akun itu di halaman TikTok.`)
  }
  // Baris pilihan akun/toko harus ada dulu; yang sudah ada tak disentuh.
  await serviceRequest('tiktok_connections?on_conflict=workspace_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({ workspace_id: workspaceId }),
  })
  await serviceRequest('tiktok_api_connections?on_conflict=workspace_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      workspace_id: workspaceId, app_id: TIKTOK_APP_ID, access_token: j.data.access_token,
      scope: j.data.scope || null, advertiser_ids: ids, is_active: true,
      connected_at: new Date().toISOString(), activated_at: new Date().toISOString(),
    }),
  })
  return { advertiser_count: ids.length }
}

// Putuskan koneksi: baris pilihan akun/toko dulu, baru token API resmi. Kalau
// yang pertama ditolak, tak ada yang berubah.
export async function disconnectServerSide(userJwt, workspaceId) {
  await assertIsOwner(userJwt, workspaceId)
  const ws = encodeURIComponent(workspaceId)
  const del = (table) => serviceRequest(`${table}?workspace_id=eq.${ws}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
  try {
    await del('tiktok_connections')
  } catch (e) {
    // FK gmvmax_tenant_adv_conn_same_ws: riwayat akun iklan menunjuk baris ini.
    if (/PostgREST 409/.test(e.message)) {
      throw new TokenError(409, 'has_history', 'Toko ini punya riwayat akun iklan, jadi tidak bisa diputus dari sini. Hubungi admin SellerOS.')
    }
    throw e
  }
  await del('tiktok_api_connections')
}

// Bungkus pemanggilan agar tiap endpoint tak menyalin blok try/catch yang sama.
// Balik null bila sudah mengirim respons error.
export async function connectionOrRespond(res, userJwt, workspaceId, opts) {
  try {
    return await resolveConnection(userJwt, workspaceId, opts)
  } catch (e) {
    if (isTokenError(e)) {
      res.status(e.http).json({ error: e.error, error_description: e.description })
      return null
    }
    res.status(502).json({ error: 'token_resolve_failed', error_description: String(e?.message || e) })
    return null
  }
}
