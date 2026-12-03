// Token MCP tt-ads untuk sync harian Mac — dari koneksi SellerOS (tabel
// tiktok_connections, "Connect TikTok" di Pengaturan → Integrasi), BUKAN dari
// Keychain Claude Code. Entri Keychain tak menyimpan refresh_token, jadi tiap
// kali habis harus /mcp manual (3 Des 2026: NO_TOKEN). Koneksi SellerOS punya
// refresh_token → diperpanjang sendiri di sini dan ditulis balik ke DB.
//
// Keluaran: file MCP config (chmod 600) berisi server `tiktok-ads` + header
// Authorization, untuk `claude -p --mcp-config <file> --strict-mcp-config`.
// Path file → argv[2]. TIDAK pernah mencetak token; stdout = satu baris JSON.
// Exit: 0 OK · 3 env/koneksi tak ada · 4 refresh gagal (perlu Sambungkan ulang).
//
// Pakai: node scripts/gmvmax-mcp-token.mjs <out.json>
// Env  : GMVMAX_TIKTOK_WORKSPACE_ID (default Asterixsty), GMVMAX_TOKEN_MARGIN_MIN
//        (default 360 — perpanjang bila sisa < 6 jam; run bisa berjam-jam).
import { readFileSync, existsSync, writeFileSync, chmodSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { loadMcpTokenFromSupabase, mcpConfigFor } from '../src/gmvmax/providers/supabaseTokenStore.mjs'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = process.argv[2]
const WS = process.env.GMVMAX_TIKTOK_WORKSPACE_ID || '10280d7b-2994-4a40-b639-2d88e0e2018b'
const MARGIN_MIN = Number(process.env.GMVMAX_TOKEN_MARGIN_MIN || 360)
const emit = (o) => process.stdout.write(JSON.stringify({ ts: new Date().toISOString(), event: 'TOKEN_SELLEROS', ...o }) + '\n')

function parseEnv(file) {
  const p = join(REPO, file)
  if (!existsSync(p)) return {}
  return Object.fromEntries(readFileSync(p, 'utf8').split('\n').map(l => l.trim())
    .filter(l => l && !l.startsWith('#') && l.includes('='))
    .map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')] }))
}
const env = { ...parseEnv('.env.local'), ...parseEnv('.env.sync.local'), ...process.env }
const URL_ = env.SUPABASE_URL || env.VITE_SUPABASE_URL, KEY = env.SUPABASE_SECRET_KEY
if (!OUT) { emit({ state: 'USAGE', message: 'path file keluaran wajib' }); process.exit(2) }
if (!URL_ || !KEY) { emit({ state: 'NO_ENV' }); process.exit(3) }

const supabase = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
let t
try {
  t = await loadMcpTokenFromSupabase({ supabase, workspaceId: WS, marginMs: MARGIN_MIN * 60000 })
} catch (e) {
  const msg = String(e?.message || e)
  const noConn = /Belum ada koneksi|baca tiktok_connections/.test(msg)
  emit({ state: noConn ? 'NO_CONNECTION' : 'REFRESH_FAILED', workspace: WS, message: msg.slice(0, 200) })
  process.exit(noConn ? 3 : 4)
}
writeFileSync(OUT, JSON.stringify(mcpConfigFor(t)), { mode: 0o600 })
chmodSync(OUT, 0o600)
emit({
  state: 'OK', source: t.source, workspace: WS, canSelfRenew: t.canSelfRenew,
  expiresAt: new Date(t.expiresAt).toISOString(), remaining_min: Math.round((t.expiresAt - Date.now()) / 60000),
})
process.exit(0)
