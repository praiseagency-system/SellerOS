// Pilih jalur TikTok satu workspace: Marketing API resmi bila sudah DIAKTIFKAN
// (tiktok_api_connections.is_active), selain itu MCP seperti semula.
import { loadMcpTokenFromSupabase } from './supabaseTokenStore.mjs'
import { TikTokMcpProvider } from './tiktokMcp.mjs'
import { TikTokOfficialApiProvider } from './tiktokOfficial.mjs'

// Tabel belum ada (migrasi 0076 belum dijalankan) = belum ada koneksi resmi.
const TABLE_MISSING = new Set(['42P01', 'PGRST205'])

export async function loadOfficialConnection(supabase, workspaceId) {
  const { data, error } = await supabase.from('tiktok_api_connections')
    .select('access_token, advertiser_ids, is_active').eq('workspace_id', workspaceId).maybeSingle()
  if (error) {
    if (TABLE_MISSING.has(error.code)) return null
    throw new Error(`baca tiktok_api_connections gagal: ${error.message}`)
  }
  return data
}

// → { provider, accessToken, source, expiresAt (null = tak kedaluwarsa), canSelfRenew }
export async function loadTiktokProvider({ supabase, workspaceId }) {
  const loadMcp = async () => {
    const t = await loadMcpTokenFromSupabase({ supabase, workspaceId })
    return { ...t, provider: new TikTokMcpProvider({ token: t.accessToken, serverUrl: t.serverUrl, expiresAt: t.expiresAt }) }
  }
  const off = await loadOfficialConnection(supabase, workspaceId)
  if (off?.is_active) {
    return {
      provider: new TikTokOfficialApiProvider({ token: off.access_token, advertiserIds: off.advertiser_ids || [], loadMcp: async () => (await loadMcp()).provider }),
      accessToken: off.access_token, source: 'official', expiresAt: null, canSelfRenew: false,
    }
  }
  return loadMcp()
}
