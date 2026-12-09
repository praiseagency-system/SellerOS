// Perubahan SETTING campaign → entri Log Optimasi (gmvmax_action_log).
//
// KENAPA ADA: Log Optimasi selama ini hanya terisi dari aksi di SellerOS
// (keputusan 🔔, eksekusi, catatan manual). Budget/Target ROAS/status/produk yang
// diubah langsung di Ads Manager tak pernah masuk jurnal — hanya terlihat di panel
// riwayat Campaign Ads (diff antar-hari di browser). Kejadian 9 Des 2026: jurnal
// tampak "berhenti" di 6 Okt padahal sync harian jalan terus. Modul ini menulis
// diff yang sama ke jurnal, sekali per campaign per potret.
//
// ATURAN:
//   * Pembanding per campaign = potret ASLI terakhir sebelum tanggal ini yang
//     memuat campaign itu (lookback 14 hari). Potret hasil backfill dibuang
//     dulu (dropBackfilledSnapshots — aturan yang sama dgn panel Campaign Ads),
//     supaya keadaan SEKARANG yang distempel ke tanggal lama tak dicatat sbg
//     perubahan palsu. Kalau potret tanggal ini sendiri hasil backfill → dilewati.
//   * Campaign yang tak ada di potret mana pun sebelumnya baru dicatat "Campaign
//     baru" bila workspace punya potret sebelumnya (bukan potret perdana).
//   * Sumber ditandai: perubahan yang cocok dengan approval EXECUTED (campaign +
//     jenis aksi, dieksekusi di antara dua potret) = "via SellerOS 🔔"; sisanya
//     "di luar SellerOS". Entri 🔔 aslinya tetap ada — ini konfirmasi dari TikTok.
//   * IDEMPOTEN tanpa migrasi: kunci = (workspace, snapshot_date, tag, nama
//     campaign). Run ulang → isi sama dilewati, isi berbeda diperbarui.
//   * created_at = saat potret diambil (created_at baris settings tertua tanggal
//     itu), bukan saat skrip jalan — backfill pun tersusun kronologis.
import { diffSettings } from './campaignSettings.mjs'
import { dropBackfilledSnapshots } from '../utils/gmvmaxCampaignDiff.js'

export const SETTING_TAG = 'Setting'
export const LOOKBACK_DAYS = 14
const ACCOUNT_LABEL = 'Campaign GMV Max'
const FIELD_ACTION = { budget: 'BUDGET_UPDATE', roas_bid: 'ROI_UPDATE', operation_status: 'STATUS_UPDATE' }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const SELECT_COLS = 'campaign_id,campaign_name,snapshot_date,budget,roas_bid,operation_status,deep_bid_type,optimization_goal,item_group_ids,auto_budget,modify_time,created_at'

const tgl = (d) => { const [, m, dd] = d.split('-'); return `${+dd} ${MONTHS[+m - 1]}` }
export const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
const rupiah = (v) => `Rp${Math.round(Number(v)).toLocaleString('id-ID')}`
const STATUS = { ENABLE: 'Aktif', DISABLE: 'Nonaktif', DELETE: 'Dihapus' }

export function fmtValue(field, v) {
  if (v == null || v === '') return '–'
  if (field === 'budget') return Number.isFinite(Number(v)) ? rupiah(v) : String(v)
  if (field === 'operation_status') return STATUS[v] || String(v)
  if (field === 'auto_budget_enabled') return v === true || v === 'true' ? 'ON' : 'OFF'
  return String(v)
}

// Satu perubahan → potongan teks. Pure.
export function describeChange(ch) {
  if (ch.field === '_new') return 'Campaign baru terdeteksi'
  return `${ch.label}: ${fmtValue(ch.field, ch.from)} → ${fmtValue(ch.field, ch.to)}`
}

// Approval EXECUTED yang menjelaskan perubahan ini? Pure.
// approvals = [{ action_type, target:{campaign_id}, executed_at }]
function matchedBySellerOS(ch, approvals) {
  const type = FIELD_ACTION[ch.field]
  if (!type) return false
  return approvals.some(a => a.action_type === type && String(a.target?.campaign_id ?? '') === String(ch.campaign_id))
}

// Baris baseline per campaign: potret asli terakhir (< date) yang memuatnya.
// clean = baris settings tanpa potret backfill. → Map(campaign_id → row)
export function baselineByCampaign(clean, date) {
  const best = new Map()
  for (const r of clean) {
    if (r.snapshot_date >= date) continue
    const b = best.get(r.campaign_id)
    if (!b || r.snapshot_date > b.snapshot_date) best.set(r.campaign_id, r)
  }
  return best
}

// Daftar perubahan (diff) → baris gmvmax_action_log, 1 per campaign. Pure.
// changes: output diffSettings (+ baseline_date per perubahan).
export function buildSettingsLogEntries({ workspaceId, date, detectedAt, changes = [], approvals = [] }) {
  const byCampaign = new Map()
  for (const ch of changes) {
    if (!byCampaign.has(ch.campaign_id)) byCampaign.set(ch.campaign_id, [])
    byCampaign.get(ch.campaign_id).push(ch)
  }
  const out = []
  for (const [campaignId, list] of byCampaign) {
    const name = list.find(c => c.campaign_name)?.campaign_name || `Campaign ${campaignId}`
    const parts = list.map(describeChange)
    const viaFlags = list.map(ch => matchedBySellerOS(ch, approvals))
    const nVia = viaFlags.filter(Boolean).length
    const sumber = nVia === 0 ? 'sumber: di luar SellerOS (Ads Manager / Seller Centre / otomatis TikTok)'
      : nVia === list.length ? 'sumber: eksekusi SellerOS 🔔'
        : `sumber: sebagian via SellerOS 🔔 (${list.filter((_, i) => viaFlags[i]).map(c => c.label).join(', ')}), sisanya di luar SellerOS`
    const base = list[0].baseline_date
    const potret = base ? `potret ${tgl(base)} → ${tgl(date)}` : `potret ${tgl(date)}`
    out.push({
      workspace_id: workspaceId,
      video_id: null,
      video_title: name,
      tiktok_account: ACCOUNT_LABEL,
      action_tag: SETTING_TAG,
      body: `[SYNC] Perubahan setting: ${parts.join('; ')} · ${potret} · ${sumber}`,
      snapshot_date: date,
      roas: null,
      created_at: detectedAt,
    })
  }
  return out
}

// Hitung diff untuk SATU workspace × tanggal dari baris settings. Pure.
// rows = semua baris settings workspace di [date-LOOKBACK, date].
// → { skipped?: string, changes, detectedAt, prevDetectedAt }
export function computeSettingChanges(rows = [], date) {
  const rawCur = rows.filter(r => r.snapshot_date === date)
  if (!rawCur.length) return { skipped: 'NO_SNAPSHOT', changes: [] }
  const clean = dropBackfilledSnapshots(rows)
  const cur = clean.filter(r => r.snapshot_date === date)
  if (!cur.length) return { skipped: 'BACKFILLED_SNAPSHOT', changes: [] }
  const base = baselineByCampaign(clean, date)
  if (!base.size) return { skipped: 'NO_BASELINE', changes: [] }

  const changes = []
  for (const c of cur) {
    const p = base.get(c.campaign_id)
    for (const ch of diffSettings(p ? [p] : [], [c])) changes.push({ ...ch, baseline_date: p?.snapshot_date ?? null })
  }
  const minTs = (list) => {
    const t = list.map(r => Date.parse(r.created_at)).filter(Number.isFinite)
    return t.length ? new Date(Math.min(...t)).toISOString() : null
  }
  const baseRows = [...base.values()]
  return { changes, detectedAt: minTs(cur), prevDetectedAt: minTs(baseRows) }
}

// Orkestrasi: baca settings + approvals, tulis ke gmvmax_action_log. Idempoten.
// dryRun → hitung saja, tak menulis. → { skipped?, changes, inserted, updated, unchanged, entries }
export async function logSettingChanges(sb, { workspaceId, date, dryRun = false, now = new Date() }) {
  const { data: rows, error } = await sb.from('gmvmax_campaign_settings').select(SELECT_COLS)
    .eq('workspace_id', workspaceId)
    .gte('snapshot_date', addDays(date, -LOOKBACK_DAYS))
    .lte('snapshot_date', date)
  if (error) throw new Error(`baca campaign settings gagal: ${error.message}`)

  const r = computeSettingChanges(rows || [], date)
  const empty = { changes: 0, inserted: 0, updated: 0, unchanged: 0, entries: [] }
  if (r.skipped) return { ...empty, skipped: r.skipped }
  if (!r.changes.length) return empty
  const detectedAt = r.detectedAt || now.toISOString()

  // Approval yang dieksekusi di antara potret pembanding dan potret ini.
  let approvals = []
  {
    let q = sb.from('gmvmax_approvals').select('action_type,target,executed_at')
      .eq('workspace_id', workspaceId).eq('status', 'EXECUTED')
      .in('action_type', Object.values(FIELD_ACTION))
      .lte('executed_at', detectedAt)
    if (r.prevDetectedAt) q = q.gte('executed_at', r.prevDetectedAt)
    const { data, error: e2 } = await q
    if (e2) throw new Error(`baca approvals gagal: ${e2.message}`)
    approvals = data || []
  }

  const entries = buildSettingsLogEntries({ workspaceId, date, detectedAt, changes: r.changes, approvals })
  const res = { changes: r.changes.length, inserted: 0, updated: 0, unchanged: 0, entries }
  if (dryRun) return res

  const { data: existing, error: e3 } = await sb.from('gmvmax_action_log').select('id,video_title,body')
    .eq('workspace_id', workspaceId).eq('snapshot_date', date).eq('action_tag', SETTING_TAG)
  if (e3) throw new Error(`baca log lama gagal: ${e3.message}`)
  const byTitle = new Map((existing || []).map(e => [e.video_title, e]))

  const toInsert = []
  for (const en of entries) {
    const old = byTitle.get(en.video_title)
    if (!old) { toInsert.push(en); continue }
    if (old.body === en.body) { res.unchanged++; continue }
    const { error: e4 } = await sb.from('gmvmax_action_log').update({ body: en.body }).eq('id', old.id)
    if (e4) throw new Error(`perbarui log gagal: ${e4.message}`)
    res.updated++
  }
  if (toInsert.length) {
    const { error: e5 } = await sb.from('gmvmax_action_log').insert(toInsert)
    if (e5) throw new Error(`tulis log gagal: ${e5.message}`)
    res.inserted = toInsert.length
  }
  return res
}
