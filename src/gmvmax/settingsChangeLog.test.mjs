import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeSettingChanges, buildSettingsLogEntries, logSettingChanges, fmtValue, SETTING_TAG } from './settingsChangeLog.mjs'

const WS = 'ws-1'
// Potret D diambil D+1 ~00.30 UTC (07.30 WIB) → bukan backfill.
const row = (date, id, over = {}) => ({
  campaign_id: id, campaign_name: `GMV ${id}`, snapshot_date: date,
  budget: 500000, roas_bid: 6, operation_status: 'ENABLE', deep_bid_type: 'VO_MIN_ROAS',
  optimization_goal: 'VALUE', item_group_ids: ['a', 'b'], auto_budget: { auto_budget_enabled: false },
  modify_time: `${date}T03:00:00.000Z`,
  created_at: new Date(Date.parse(`${date}T00:30:00Z`) + 86400000).toISOString(),
  ...over,
})

test('computeSettingChanges: budget & ROAS berubah → tercatat dgn baseline_date', () => {
  const rows = [row('2026-12-07', 'c1'), row('2026-12-08', 'c1', { budget: 750000, roas_bid: 5.5 })]
  const r = computeSettingChanges(rows, '2026-12-08')
  assert.equal(r.skipped, undefined)
  assert.deepEqual(r.changes.map(c => c.field).sort(), ['budget', 'roas_bid'])
  assert.equal(r.changes[0].baseline_date, '2026-12-07')
  assert.equal(r.detectedAt, '2026-12-09T00:30:00.000Z')
})

test('computeSettingChanges: tak ada perubahan → kosong', () => {
  const r = computeSettingChanges([row('2026-12-07', 'c1'), row('2026-12-08', 'c1')], '2026-12-08')
  assert.equal(r.changes.length, 0)
})

test('computeSettingChanges: potret tanggal ini hasil backfill → dilewati', () => {
  const late = row('2026-12-08', 'c1', { budget: 1, created_at: '2026-12-11T05:00:00.000Z' })
  const r = computeSettingChanges([row('2026-12-07', 'c1'), late], '2026-12-08')
  assert.equal(r.skipped, 'BACKFILLED_SNAPSHOT')
})

test('computeSettingChanges: pembanding backfill di tengah dilompati → bandingkan ke potret asli sebelumnya', () => {
  const rows = [
    row('2026-12-06', 'c1'),
    row('2026-12-07', 'c1', { budget: 999, created_at: '2026-12-10T00:00:00.000Z' }), // backfill
    row('2026-12-08', 'c1'),
  ]
  const r = computeSettingChanges(rows, '2026-12-08')
  assert.equal(r.changes.length, 0) // 6 Des vs 8 Des identik; nilai palsu 7 Des diabaikan
})

test('computeSettingChanges: potret perdana workspace → NO_BASELINE (bukan "campaign baru" massal)', () => {
  const r = computeSettingChanges([row('2026-12-08', 'c1'), row('2026-12-08', 'c2')], '2026-12-08')
  assert.equal(r.skipped, 'NO_BASELINE')
})

test('computeSettingChanges: campaign yg absen sehari (capture gagal) dibandingkan ke potret terakhirnya, bukan "baru"', () => {
  const rows = [row('2026-12-06', 'c1'), row('2026-12-06', 'c2'), row('2026-12-07', 'c1'), row('2026-12-08', 'c1'), row('2026-12-08', 'c2', { roas_bid: 7 })]
  const r = computeSettingChanges(rows, '2026-12-08')
  assert.equal(r.changes.length, 1)
  assert.equal(r.changes[0].field, 'roas_bid')
  assert.equal(r.changes[0].baseline_date, '2026-12-06')
})

test('computeSettingChanges: campaign benar-benar baru → _new', () => {
  const r = computeSettingChanges([row('2026-12-07', 'c1'), row('2026-12-08', 'c1'), row('2026-12-08', 'c9')], '2026-12-08')
  assert.deepEqual(r.changes.map(c => [c.campaign_id, c.field]), [['c9', '_new']])
})

test('fmtValue: rupiah, status, auto-budget', () => {
  assert.equal(fmtValue('budget', 750000), 'Rp750.000')
  assert.equal(fmtValue('operation_status', 'DISABLE'), 'Nonaktif')
  assert.equal(fmtValue('auto_budget_enabled', true), 'ON')
  assert.equal(fmtValue('roas_bid', null), '–')
})

test('buildSettingsLogEntries: 1 entri per campaign + sumber di luar / via SellerOS', () => {
  const changes = [
    { campaign_id: 'c1', campaign_name: 'GMV c1', field: 'budget', label: 'Budget', from: 500000, to: 750000, baseline_date: '2026-12-07' },
    { campaign_id: 'c1', campaign_name: 'GMV c1', field: 'roas_bid', label: 'Target ROAS', from: 6, to: 5.5, baseline_date: '2026-12-07' },
    { campaign_id: 'c2', campaign_name: 'GMV c2', field: 'operation_status', label: 'Status', from: 'ENABLE', to: 'DISABLE', baseline_date: '2026-12-07' },
  ]
  const approvals = [{ action_type: 'STATUS_UPDATE', target: { campaign_id: 'c2' } }]
  const out = buildSettingsLogEntries({ workspaceId: WS, date: '2026-12-08', detectedAt: 'T', changes, approvals })
  assert.equal(out.length, 2)
  assert.equal(out[0].action_tag, SETTING_TAG)
  assert.equal(out[0].video_title, 'GMV c1')
  assert.equal(out[0].created_at, 'T')
  assert.equal(out[0].body, '[SYNC] Perubahan setting: Budget: Rp500.000 → Rp750.000; Target ROAS: 6 → 5.5 · potret 7 Des → 8 Des · sumber: di luar SellerOS (Ads Manager / Seller Centre / otomatis TikTok)')
  assert.match(out[1].body, /Status: Aktif → Nonaktif .* sumber: eksekusi SellerOS 🔔$/)
})

// ── Supabase palsu minimal (cukup utk rantai query yang dipakai modul) ──────────
function fakeSb(tables) {
  const calls = { inserts: [], updates: [] }
  const from = (t) => {
    const f = []
    const q = {
      select: () => q, eq: (k, v) => (f.push(r => r[k] === v), q),
      gte: (k, v) => (f.push(r => r[k] >= v), q), lte: (k, v) => (f.push(r => r[k] <= v), q),
      in: (k, vs) => (f.push(r => vs.includes(r[k])), q),
      then: (res) => res({ data: (tables[t] || []).filter(r => f.every(fn => fn(r))), error: null }),
      insert: (rows) => { calls.inserts.push(...rows); (tables[t] ||= []).push(...rows.map((r, i) => ({ id: `n${i}`, ...r }))); return Promise.resolve({ error: null }) },
      update: (patch) => ({ eq: (_k, id) => { calls.updates.push({ id, ...patch }); const r = tables[t].find(x => x.id === id); Object.assign(r, patch); return Promise.resolve({ error: null }) } }),
    }
    return q
  }
  return { from, calls }
}

test('logSettingChanges: tulis sekali, run ulang = no-op (idempoten)', async () => {
  const settings = [row('2026-12-07', 'c1'), row('2026-12-08', 'c1', { budget: 750000 })].map(r => ({ ...r, workspace_id: WS }))
  const tables = { gmvmax_campaign_settings: settings, gmvmax_approvals: [], gmvmax_action_log: [] }
  const sb = fakeSb(tables)
  const a = await logSettingChanges(sb, { workspaceId: WS, date: '2026-12-08' })
  assert.equal(a.inserted, 1)
  assert.equal(tables.gmvmax_action_log[0].workspace_id, WS)
  const b = await logSettingChanges(sb, { workspaceId: WS, date: '2026-12-08' })
  assert.deepEqual([b.inserted, b.updated, b.unchanged], [0, 0, 1])
})

test('logSettingChanges: dry-run tak menulis', async () => {
  const settings = [row('2026-12-07', 'c1'), row('2026-12-08', 'c1', { budget: 750000 })].map(r => ({ ...r, workspace_id: WS }))
  const tables = { gmvmax_campaign_settings: settings, gmvmax_approvals: [], gmvmax_action_log: [] }
  const r = await logSettingChanges(fakeSb(tables), { workspaceId: WS, date: '2026-12-08', dryRun: true })
  assert.equal(r.entries.length, 1)
  assert.equal(tables.gmvmax_action_log.length, 0)
})
