// Kode spark dari Pikat — sisi browser (28 Sep 2026).
// Alur: tarik (server menulis pikat_spark_inbox) → pratinjau tiap kode baru
// (tt_video_info_get, read-only) → tim Ads mencentang → ikat lewat bindSparkNow
// (baris approval bersumber PIKAT + read-back + Log Optimasi, kill switch berlaku).
import { supabase } from '../lib/supabase'
import { judgePreview, petaIkatan, terikatSekarang, perluJadiTerikat, STATUS_DISAMAKAN, SARING_BUKAN_ANTREAN } from '../utils/sparkPreview'
import { postJson as post } from '../lib/apiClient'
import { getCurrentWorkspaceId } from '../utils/workspace'
import { fetchSparkInfo, proposeSparkBind } from './gmvmaxSpark'
import { getConnection } from './tiktokConnection'

// Status yang masih menunggu keputusan tim Ads (tampil di tab utama).
export const OPEN_STATUSES = ['NEW', 'READY', 'INVALID', 'MISMATCH', 'FAILED']

const wsOrThrow = () => {
  const wsId = getCurrentWorkspaceId()
  if (!wsId) throw new Error('Workspace tidak aktif.')
  return wsId
}

// Kolom non-rahasia saja — token tak di-grant ke browser (0064).
export async function getPikatLink() {
  const wsId = getCurrentWorkspaceId()
  if (!wsId) return null
  const { data, error } = await supabase.from('pikat_links')
    .select('workspace_id, token_hint, pikat_workspace_name, connected_at, last_pulled_at, last_error')
    .eq('workspace_id', wsId).maybeSingle()
  if (error) throw error
  return data
}

export const connectPikat = (token) => post('/api/pikat/spark-codes', { workspace_id: wsOrThrow(), action: 'connect', token })
export const disconnectPikat = () => post('/api/pikat/spark-codes', { workspace_id: wsOrThrow(), action: 'disconnect' })
export const pullPikat = () => post('/api/pikat/spark-codes', { workspace_id: wsOrThrow(), action: 'pull' })
// Kirim status kotak masuk ke Pikat (Spark Center). Dihitung server dari database.
export const reportPikat = () => post('/api/pikat/spark-codes', { workspace_id: wsOrThrow(), action: 'report' })
// Panen kode ad account + permintaan kode (F3/F4) — panggilan terpisah dari tarikan.
export const PIKAT_HARVEST_EVENT = 'pikat:harvested'
export async function harvestPikat() {
  const r = await post('/api/pikat/spark-codes', { workspace_id: wsOrThrow(), action: 'harvest' })
  // Pipeline boost ikut diubah server (status Pikat, Kode tersedia, Terpasang) → segarkan.
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(PIKAT_HARVEST_EVENT, { detail: r }))
  return r
}

// Kinerja iklan 7 snapshot terakhir untuk video di kotak masuk — video affiliate
// sering SUDAH dipakai GMV Max lewat izin afiliasi sebelum kodenya diikat.
export async function loadAdsStats(videoIds) {
  const wsId = wsOrThrow()
  const ids = [...new Set(videoIds.map(String))]
  const out = new Map()
  if (!ids.length) return out
  const { data: imps, error: e1 } = await supabase.from('gmvmax_imports')
    .select('id, snapshot_date').eq('workspace_id', wsId).eq('is_current', true)
    .order('snapshot_date', { ascending: false, nullsFirst: false }).limit(7)
  if (e1) throw e1
  if (!imps?.length) return out
  // Urutan snapshot (0 = terbaru) — status tayang diambil dari snapshot paling baru.
  const urutan = new Map(imps.map((x, i) => [x.id, i]))
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('gmvmax_creatives')
      .select('import_id, video_id, cost, gross_revenue, sku_orders, status, auth_type')
      .in('import_id', imps.map(x => x.id)).in('video_id', ids.slice(i, i + 100))
      .eq('creative_type', 'Video').limit(5000)
    if (error) throw error
    for (const c of data || []) {
      const k = String(c.video_id)
      const o = out.get(k) || { cost: 0, revenue: 0, orders: 0, authTypes: new Set(), status: null, statusRank: Infinity }
      o.cost += Number(c.cost) || 0
      o.revenue += Number(c.gross_revenue) || 0
      o.orders += Number(c.sku_orders) || 0
      if (c.auth_type) o.authTypes.add(c.auth_type)
      const rank = urutan.get(c.import_id) ?? Infinity
      if (c.status && rank < o.statusRank) { o.status = c.status; o.statusRank = rank }
      out.set(k, o)
    }
  }
  return out
}

// Seluruh kotak masuk, per 1.000 baris (batas PostgREST). Dulu hanya 1.000
// baris pertama — kode di luar itu tak pernah terlihat. Batas aman 5.000.
export async function listInbox() {
  const ws = wsOrThrow()
  const all = []
  for (let from = 0; from < 5000; from += 1000) {
    const { data, error } = await supabase.from('pikat_spark_inbox')
      .select('*').eq('workspace_id', ws)
      .order('recorded_at', { ascending: false, nullsFirst: false })
      .order('id', { ascending: true })
      .range(from, from + 999)
    if (error) throw error
    all.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return syncWithApprovals(all)
}

// Video yang sudah terikat menurut potret spark_auth terbaru dari worker —
// menangkap ikatan yang dibuat di luar kotak ini (tempel manual / Ads Manager).
// Hanya AKUN ADS AKTIF (Pengaturan → Integrasi): setelah pindah akun, otorisasi
// akun lama tak boleh membuat kode dicap "sudah terikat" (sama dengan
// activeSparkAuth di api/_lib/pikat.js).
export async function loadBoundVideoIds() {
  const wsId = wsOrThrow()
  const conn = await getConnection(wsId).catch(() => null)
  const adv = conn?.advertiser_id ? String(conn.advertiser_id) : null
  const scoped = (q) => (adv ? q.eq('advertiser_id', adv) : q)
  const { data: last } = await scoped(supabase.from('gmvmax_spark_auth')
    .select('snapshot_date, created_at').eq('workspace_id', wsId))
    .order('snapshot_date', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (!last?.snapshot_date) return new Set()
  const { data } = await scoped(supabase.from('gmvmax_spark_auth')
    .select('item_id, ad_auth_status').eq('workspace_id', wsId).eq('snapshot_date', last.snapshot_date))
    .limit(5000)
  // Ikat/lepas yang dieksekusi sesudah potret pagi menang atas potret. Gagal baca
  // = galat (bukan potret mentah), supaya video yang baru dilepas tak dicap terikat.
  const { data: aksi, error } = await supabase.from('gmvmax_approvals')
    .select('action_type, target, execution_result, executed_at')
    .eq('workspace_id', wsId).eq('status', 'EXECUTED').in('action_type', ['SPARK_BIND', 'SPARK_UNBIND'])
    .gt('executed_at', last.created_at).order('executed_at', { ascending: true }).limit(1000)
  if (error) throw error
  return terikatSekarang(data, petaIkatan(aksi || []))
}

// Pindahkan baris yang videonya ternyata sudah terikat ke "Sudah terikat".
// Gagal menyimpan tak menghalangi kotak tampil; dicoba lagi saat dibuka berikutnya.
export async function samakanTerikat(rows, bound) {
  const ids = perluJadiTerikat(rows, bound).map(r => r.id)
  if (!ids.length) return rows
  const jadi = new Set()
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('pikat_spark_inbox')
      .update({ status: 'ALREADY', updated_at: new Date().toISOString() })
      .eq('workspace_id', wsOrThrow()).in('id', ids.slice(i, i + 100))
      .in('status', STATUS_DISAMAKAN).or(SARING_BUKAN_ANTREAN).select('id')
    if (error) break
    for (const r of data || []) jadi.add(r.id)
  }
  return rows.map(r => jadi.has(r.id) ? { ...r, status: 'ALREADY' } : r)
}

async function patchRow(id, patch) {
  const { error } = await supabase.from('pikat_spark_inbox')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id).eq('workspace_id', wsOrThrow())
  if (error) throw error
}

// Aturan pratinjau dipindah ke utils/sparkPreview.js (dipakai juga pemeriksa harian server).
export { judgePreview } from '../utils/sparkPreview'

// Pratinjau satu baris NEW lalu simpan hasilnya. Read-only terhadap TikTok.
// Galat yang BUKAN penolakan TikTok (jaringan, endpoint tak ada di dev lokal,
// batas laju, MCP) tak boleh mencap kode "tidak valid" — baris dibiarkan NEW dan
// dicoba lagi (aturan sama dengan pemeriksa server scripts/pikat-spark-check.mjs).
export const isCodeRejection = (e) => e?.payload?.error === 'tiktok_error'

export async function previewRow(row, boundIds) {
  let info = null, err = null
  if (!boundIds?.has(String(row.video_id))) {
    try { info = await fetchSparkInfo(row.spark_code) } catch (e) {
      if (!isCodeRejection(e)) return row          // sementara: jangan simpan apa pun
      err = e.message || String(e)
    }
  }
  const verdict = judgePreview(row, info, err, boundIds)
  await patchRow(row.id, verdict)
  return { ...row, ...verdict }
}

// Ajukan ikatan ke 🔔 (approval PENDING bersumber PIKAT). Baris tetap READY dengan
// approval_id terisi = "menunggu di lonceng"; syncWithApprovals yang memindahkannya
// ke BOUND/FAILED setelah approval diputuskan & dieksekusi di 🔔.
export async function bindRow(row) {
  const { data: userRes } = await supabase.auth.getUser()
  try {
    const ap = await proposeSparkBind({
      authCode: row.spark_code,
      videoId: row.video_id,
      videoTitle: row.preview?.title || row.label || '',
      author: row.preview?.author || row.tiktok_username || '',
      reason: `Kode dari Pikat (${row.source || 'kreator'}${row.label ? ` · ${row.label}` : ''}) — @${row.tiktok_username || '?'}`,
    })
    await patchRow(row.id, { approval_id: ap.id, decided_by: userRes?.user?.id ?? null, decided_at: new Date().toISOString() })
    return { ok: true, queued: true }
  } catch (e) {
    return { ok: false, error: e.message || String(e) }
  }
}

// ── Ajukan langsung dari pipeline "Kode diminta" (20 Des 2026) ──────────────
// Keluhan user: video yang SUDAH berkode masih harus disalin kodenya lalu
// ditempel di "Tempel kode manual". Kini baris pipeline punya tombol Ajukan:
// kode dipratinjau (read-only), dicek milik video ini & belum kedaluwarsa, lalu
// masuk 🔔 — jalur yang sama dengan tombol Ajukan di kotak Kode dari Pikat.

// video_id → approval_id untuk ikatan SPARK_BIND yang masih menunggu di 🔔
// (PENDING belum lewat TTL, atau APPROVED yang sedang dieksekusi).
export async function loadPendingSparkBinds() {
  const { data, error } = await supabase.from('gmvmax_approvals')
    .select('id, status, target, expires_at')
    .eq('workspace_id', wsOrThrow()).eq('action_type', 'SPARK_BIND')
    .in('status', ['PENDING', 'APPROVED'])
    .order('created_at', { ascending: false }).limit(1000)
  if (error) throw error
  const now = Date.now()
  const out = new Map()
  for (const a of data || []) {
    const vid = a.target?.video_id
    if (!vid || out.has(String(vid))) continue
    if (a.status === 'PENDING' && a.expires_at && Date.parse(a.expires_at) <= now) continue
    out.set(String(vid), a.id)
  }
  return out
}

// approval_id → status (untuk tahu ikatan yang keluar dari 🔔 sudah EXECUTED atau ditolak).
export async function loadApprovalStatuses(ids) {
  if (!ids?.length) return new Map()
  const { data, error } = await supabase.from('gmvmax_approvals')
    .select('id, status').eq('workspace_id', wsOrThrow()).in('id', ids)
  if (error) throw error
  return new Map((data || []).map(a => [a.id, a.status]))
}

export async function ajukanKodeVideo({ videoId, code, title = '', account = '', source = 'MANUAL' }) {
  const vid = String(videoId)
  const kode = String(code || '').trim()
  if (!kode) throw new Error('Kode kosong.')
  // Jangan antre dua kali (mis. sudah diajukan dari kotak Pikat).
  const tunggu = await loadPendingSparkBinds().catch(() => new Map())
  if (tunggu.has(vid)) return { already: true, approvalId: tunggu.get(vid) }

  let info
  try { info = await fetchSparkInfo(kode) } catch (e) {
    throw new Error(isCodeRejection(e) ? `kode ditolak TikTok: ${e.message}` : `kode belum bisa diperiksa (${e.message}) — coba lagi sebentar`, { cause: e })
  }
  const v = judgePreview({ video_id: vid }, info, null, null)
  if (v.status === 'MISMATCH') throw new Error(`kode ini milik video lain (${v.preview.item_id}) — minta kode yang benar ke kreator`)
  if (v.status !== 'READY') throw new Error(v.preview?.error || 'kode tak bisa diikat')

  const ap = await proposeSparkBind({
    authCode: kode, videoId: vid,
    videoTitle: v.preview.title || title, author: v.preview.author || account,
    source, reason: `Kode dari pipeline Boost Center — @${account || v.preview.author || '?'}`,
  })
  // Baris kotak Pikat untuk video yang sama ikut "di lonceng", supaya tak diajukan lagi dari sana.
  try {
    const { data: userRes } = await supabase.auth.getUser()
    await supabase.from('pikat_spark_inbox')
      .update({ approval_id: ap.id, decided_by: userRes?.user?.id ?? null, decided_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('workspace_id', wsOrThrow()).eq('video_id', vid).eq('status', 'READY').is('approval_id', null)
  } catch { /* kotak gagal diperbarui tak membatalkan pengajuan */ }
  return { approvalId: ap.id, title: v.preview.title || title }
}

// Keputusan 🔔 → status kotak masuk. Murni, supaya aturannya teruji.
export function statusFromApproval(ap) {
  if (!ap) return { approval_id: null }                       // approval hilang → ajukan ulang
  if (ap.status === 'EXECUTED') return { status: 'BOUND' }
  if (ap.status === 'FAILED') return { status: 'FAILED', preview_error: ap.execution_result?.error || 'eksekusi gagal' }
  if (ap.status === 'REJECTED' || ap.status === 'EXPIRED') return { approval_id: null }
  return null                                                  // PENDING / APPROVED: masih berjalan
}

// Samakan baris "menunggu di lonceng" dengan status approval-nya.
export async function syncWithApprovals(rows) {
  const tunggu = rows.filter(r => r.approval_id && r.status === 'READY')
  if (!tunggu.length) return rows
  const { data, error } = await supabase.from('gmvmax_approvals')
    .select('id, status, execution_result').eq('workspace_id', wsOrThrow())
    .in('id', tunggu.map(r => r.approval_id))
  if (error) return rows
  const apOf = new Map((data || []).map(a => [a.id, a]))
  const out = new Map()
  for (const r of tunggu) {
    const ubah = statusFromApproval(apOf.get(r.approval_id))
    if (!ubah) continue
    const { preview_error, ...patch } = ubah
    if (preview_error) patch.preview = { ...(r.preview || {}), error: String(preview_error).slice(0, 200) }
    await patchRow(r.id, patch).catch(() => {})
    out.set(r.id, { ...r, ...patch })
  }
  return rows.map(r => out.get(r.id) || r)
}

export async function dismissRows(ids) {
  const { data: userRes } = await supabase.auth.getUser()
  const { error } = await supabase.from('pikat_spark_inbox')
    .update({ status: 'DISMISSED', decided_by: userRes?.user?.id ?? null, decided_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .in('id', ids).eq('workspace_id', wsOrThrow())
  if (error) throw error
}
