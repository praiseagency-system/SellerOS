// Isi surut Log Optimasi dari potret setting campaign yang sudah tersimpan.
// Tak memanggil TikTok — hanya membaca gmvmax_campaign_settings + gmvmax_approvals
// lalu menulis gmvmax_action_log (idempoten: aman diulang).
//
//   node src/gmvmax/settingsLogBackfill.mjs --from 2026-10-06 --to 2026-12-08 --dry-run
//   node src/gmvmax/settingsLogBackfill.mjs --from 2026-10-06 --to 2026-12-08
//   … --workspace <uuid>   # hanya satu workspace
//
// Kredensial dari env (sama dengan vpsCommit): GMVMAX_SUPABASE_URL|SUPABASE_URL|
// VITE_SUPABASE_URL + GMVMAX_SUPABASE_KEY|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY.
// Lewat scripts/gmvmax-log-backfill.sh supaya .env.local ikut termuat.
import { createClient } from '@supabase/supabase-js'
import { logSettingChanges, addDays } from './settingsChangeLog.mjs'

const firstEnv = (keys) => { for (const k of keys) if (process.env[k]) return process.env[k]; return null }
function parseArgs(a) { const r = {}; for (let i = 0; i < a.length; i++) { const t = a[i]; if (t.startsWith('--')) { const k = t.slice(2), n = a[i + 1]; if (!n || n.startsWith('--')) r[k] = true; else { r[k] = n; i++ } } } return r }
const DATE = /^\d{4}-\d{2}-\d{2}$/

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (!DATE.test(args.from || '') || !DATE.test(args.to || '') || args.from > args.to) {
    console.error('Pakai: --from YYYY-MM-DD --to YYYY-MM-DD [--workspace <uuid>] [--dry-run]'); process.exit(1)
  }
  const url = firstEnv(['GMVMAX_SUPABASE_URL', 'SUPABASE_URL', 'VITE_SUPABASE_URL'])
  const key = firstEnv(['GMVMAX_SUPABASE_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY'])
  if (!url || !key) { console.error('Env Supabase (URL + service key) belum di-set.'); process.exit(1) }
  const sb = createClient(url, key, { auth: { persistSession: false } })
  const dryRun = args['dry-run'] === true

  let workspaces = args.workspace ? [args.workspace] : null
  if (!workspaces) {
    const { data, error } = await sb.from('gmvmax_campaign_settings').select('workspace_id')
      .gte('snapshot_date', args.from).lte('snapshot_date', args.to)
    if (error) { console.error(`baca workspace gagal: ${error.message}`); process.exit(1) }
    workspaces = [...new Set((data || []).map(r => r.workspace_id))]
  }

  const tot = { changes: 0, inserted: 0, updated: 0, unchanged: 0 }
  for (const ws of workspaces) {
    for (let d = args.from; d <= args.to; d = addDays(d, 1)) {
      try {
        const r = await logSettingChanges(sb, { workspaceId: ws, date: d, dryRun })
        for (const k of Object.keys(tot)) tot[k] += r[k] || 0
        if (r.skipped && r.skipped !== 'NO_SNAPSHOT') console.log(JSON.stringify({ workspace_id: ws, date: d, skipped: r.skipped }))
        for (const e of r.entries) console.log(`${d}  ${ws.slice(0, 8)}  ${e.video_title}\n    ${e.body}`)
      } catch (e) { console.error(JSON.stringify({ workspace_id: ws, date: d, error: e.message })) }
    }
  }
  console.log(JSON.stringify({ event: dryRun ? 'SETTING_LOG_BACKFILL_DRYRUN' : 'SETTING_LOG_BACKFILL_DONE', from: args.from, to: args.to, workspaces: workspaces.length, ...tot }))
}

main().catch(e => { console.error(e.message); process.exit(1) })
