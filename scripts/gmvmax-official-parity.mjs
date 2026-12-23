// Bandingkan Marketing API resmi vs MCP untuk satu workspace, lalu (opsional)
// aktifkan jalur resmi. Hanya membaca dari TikTok; tak menulis snapshot.
//
//   node --env-file=.env.local --env-file=.env.sync.local \
//     scripts/gmvmax-official-parity.mjs --workspace Dasfelix --date 2026-12-22
//   … --activate     aktifkan bila angkanya sama
//   … --deactivate   kembali ke MCP
import { createClient } from '@supabase/supabase-js'
import { loadMcpTokenFromSupabase } from '../src/gmvmax/providers/supabaseTokenStore.mjs'
import { TikTokMcpProvider } from '../src/gmvmax/providers/tiktokMcp.mjs'
import { TikTokOfficialApiProvider } from '../src/gmvmax/providers/tiktokOfficial.mjs'
import { loadOfficialConnection } from '../src/gmvmax/providers/loadProvider.mjs'
import { loadTenantGroups } from '../src/gmvmax/connections.mjs'
import { runSync } from '../src/gmvmax/engine.mjs'

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? null : process.argv[i + 1] }
const has = (n) => process.argv.includes(`--${n}`)
const die = (m) => { console.error(m); process.exit(1) }

const sb = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY)
const name = arg('workspace') || die('--workspace <nama> wajib')
const { data: ws, error } = await sb.from('workspaces').select('id, name').eq('name', name)
if (error) die(error.message)
if (ws.length !== 1) die(`Workspace "${name}": ditemukan ${ws.length}, harus tepat 1.`)
const workspaceId = ws[0].id

async function setActive(is_active) {
  const { data, error } = await sb.from('tiktok_api_connections')
    .update({ is_active, activated_at: is_active ? new Date().toISOString() : null })
    .eq('workspace_id', workspaceId).select('workspace_id')
  if (error) die(error.message)
  if (!data.length) die('Belum ada koneksi API resmi untuk workspace ini.')
  console.log(`${name}: jalur ${is_active ? 'API RESMI aktif' : 'kembali ke MCP'}.`)
}
if (has('deactivate')) { await setActive(false); process.exit(0) }

const date = arg('date') || die('--date YYYY-MM-DD wajib')
const off = await loadOfficialConnection(sb, workspaceId)
if (!off) die('API resmi belum disambungkan (Pengaturan → Integrasi).')
const official = new TikTokOfficialApiProvider({ token: off.access_token, advertiserIds: off.advertiser_ids })
const t = await loadMcpTokenFromSupabase({ supabase: sb, workspaceId })
const mcp = new TikTokMcpProvider({ token: t.accessToken, serverUrl: t.serverUrl, expiresAt: t.expiresAt })

const group = (await loadTenantGroups(sb)).find(g => g.workspaceId === workspaceId) || die('Akun iklan/toko belum dipilih.')
let same = true
for (const a of group.advertisers) {
  const p = { advertiserId: a.advertiserId, storeId: a.storeId, date }
  const [m, o] = [await runSync(mcp, p), await runSync(official, p)]
  const row = (r) => ({ baris: r.rows.length, produk: (r.products || []).length, biaya: r.totals.cost, omzet: r.totals.revenue, order: r.totals.orders })
  const [x, y] = [row(m), row(o)]
  const ok = JSON.stringify(x) === JSON.stringify(y)
  console.log(`\nAkun ${a.advertiserId} · ${date} · ${ok ? 'SAMA' : 'BEDA'}`)
  console.table({ MCP: x, 'API resmi': y })
  same &&= ok
}
if (!same) die('\nBelum setara — jalur resmi TIDAK diaktifkan.')
if (has('activate')) await setActive(true)
else console.log('\nSetara. Jalankan lagi dengan --activate untuk mengaktifkan.')
