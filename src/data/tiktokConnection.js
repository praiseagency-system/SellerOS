// Koneksi TikTok Ads per workspace (tabel tiktok_connections, RLS owner-only).
// Memuat akun iklan & toko pilihan; tokennya ada di tiktok_api_connections.
import { supabase } from '../lib/supabase'
import { getCurrentWorkspaceId } from '../utils/workspace'

// Kolom yang boleh dibaca browser — SENGAJA tanpa access_token & refresh_token.
// Token kini diselesaikan di sisi server (api/_lib/tiktokToken.js); browser
// cukup menyebut workspace_id. `select('*')` TIDAK boleh dipakai lagi: begitu
// privilege kolom token dicabut dari `authenticated`, bintang akan gagal total
// dengan "permission denied" dan mematikan seluruh tab Integrasi.
const SAFE_COLS =
  'workspace_id, client_id, scope, token_type, expires_at, advertiser_id, ' +
  'advertiser_name, store_id, store_name, connected_by, created_at, updated_at'

// Ambil koneksi workspace aktif (atau null bila belum connect).
export async function getConnection(wsId = getCurrentWorkspaceId()) {
  if (!wsId) return null
  const { data, error } = await supabase
    .from('tiktok_connections')
    .select(SAFE_COLS)
    .eq('workspace_id', wsId)
    .maybeSingle()
  if (error) throw error
  return data || null
}

// Koneksi Marketing API resmi (tanpa token). Null bila belum tersambung atau
// migrasi 0076 belum dijalankan.
export async function getOfficialConnection(wsId = getCurrentWorkspaceId()) {
  if (!wsId) return null
  const { data, error } = await supabase
    .from('tiktok_api_connections')
    .select('workspace_id, advertiser_ids, is_active, connected_at')
    .eq('workspace_id', wsId)
    .maybeSingle()
  if (error) {
    if (error.code === 'PGRST205' || error.code === '42P01') return null
    throw error
  }
  return data || null
}

// Simpan akun iklan + toko terpilih (1 workspace ↔ 1 akun ↔ 1 toko). Keduanya
// wajib: worker melewati workspace yang store_id-nya kosong. Baris koneksi dan
// token hanya ditulis server (api/_lib/tiktokToken.js).
export async function saveAdvertiser({ advertiser_id, advertiser_name, store_id, store_name }, wsId = getCurrentWorkspaceId()) {
  if (!wsId) throw new Error('Workspace tidak aktif.')
  if (!advertiser_id || !store_id) throw new Error('Akun iklan dan toko wajib dipilih.')
  const { error } = await supabase.from('tiktok_connections')
    .update({ advertiser_id, advertiser_name, store_id, store_name, updated_at: new Date().toISOString() })
    .eq('workspace_id', wsId)
  if (error) throw error
}
