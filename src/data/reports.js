// Report (migrasi 0072) — daftar, buat, ubah teks, kunci, link baca-saja.
//
// Tabel `reports` hanya bisa DIBACA anggota workspace; semua penulisan lewat
// RPC (report_create/update/set_status/share/unshare/delete) yang memeriksa
// can_ws_write. Snapshot dibekukan di DB (trigger) — tidak ada jalan untuk
// mengubah angkanya sesudah report dibuat.
//
// Pengumpul data (gatherStore/gatherAds) memuat sumber yang sudah ada lalu
// menyerahkannya ke penyusun murni di utils/reportSnapshot.js.
import { supabase } from '../lib/supabase'
import { postJson } from '../lib/apiClient'
import { getCurrentWorkspaceId } from '../utils/workspace'
import { loadStore } from './storeDataset'
import { listImports, loadCreatives } from './gmvmaxImports'
import { getThresholds } from './gmvmaxSettings'
import { listActionLog } from './gmvmaxActionLog'
import { loadVideoMeta } from './gmvmaxVideoMeta'
import { listProducts } from './calcProducts'
import { loadTodoLog } from './nextTodo'
import { listCampaigns } from './campaigns'
import {
  buildStoreMonthlySnapshot, buildStoreCustomSnapshot, buildAdsSnapshot, buildCampaignSnapshot,
  monthRange, prevMonth, prevRange, addDays,
} from '../utils/reportSnapshot'
import { campaignPeriods, periodSpan } from '../utils/campaignPeriods'

const wsOrThrow = () => {
  const wsId = getCurrentWorkspaceId()
  if (!wsId) throw new Error('Workspace tidak aktif.')
  return wsId
}

export function friendlyReportError(e) {
  const msg = e?.message || String(e || '')
  if (/report_|reports|does not exist|schema cache|PGRST20[2-5]/.test(msg) && /(does not exist|schema cache|not find|Could not find)/i.test(msg)) {
    return 'Fitur Report belum aktif: migrasi 0072 belum dijalankan di Supabase.'
  }
  if (/not authorized/.test(msg)) return 'Peran kamu hanya bisa melihat (viewer).'
  if (/report is final/.test(msg)) return 'Report sudah dikunci — buka kunci dulu untuk mengubah teks.'
  if (/report must be final/.test(msg)) return 'Kunci report dulu sebelum membuat link baca-saja.'
  if (/snapshot too large/.test(msg)) return 'Data report terlalu besar untuk disimpan. Persempit periodenya.'
  if (/ai_unconfigured|AI belum dikonfigurasi/.test(msg)) return 'AI belum dikonfigurasi di server (ANTHROPIC_*). Isi teks manual dulu.'
  if (/balasan non-JSON \((404|405)\)/.test(msg)) return 'Endpoint AI tidak tersedia di server ini (dev lokal tanpa fungsi api/). Coba di deploy Vercel.'
  if (/57014|statement timeout|canceling statement/i.test(msg)) return 'Database sedang sibuk (timeout). Tunggu sebentar lalu coba lagi.'
  return msg || 'Gagal. Coba lagi.'
}

const LIST_COLS = 'id, report_type, name, period_start, period_end, period_label, status, share_token, created_by_name, created_at, updated_at, finalized_at'

export async function listReports() {
  const { data, error } = await supabase.from('reports').select(LIST_COLS)
    .eq('workspace_id', wsOrThrow()).order('created_at', { ascending: false }).limit(500)
  if (error) throw error
  return data || []
}

export async function getReport(id) {
  const { data, error } = await supabase.from('reports').select('*')
    .eq('workspace_id', wsOrThrow()).eq('id', id).maybeSingle()
  if (error) throw error
  return data
}

export async function createReport({ type, name, start, end, label, snapshot, show = {}, byName = '' }) {
  const { data, error } = await supabase.rpc('report_create', {
    p_ws: wsOrThrow(), p_type: type, p_name: name, p_start: start, p_end: end, p_label: label,
    p_snapshot: snapshot, p_show: show, p_by_name: byName,
  })
  if (error) throw error
  return data
}

export async function updateReport(id, { name = null, texts = null, show = null } = {}) {
  const { error } = await supabase.rpc('report_update', { p_id: id, p_name: name, p_texts: texts, p_show: show })
  if (error) throw error
}
export async function setReportStatus(id, status) {
  const { error } = await supabase.rpc('report_set_status', { p_id: id, p_status: status })
  if (error) throw error
}
export async function shareReport(id) {
  const { data, error } = await supabase.rpc('report_share', { p_id: id })
  if (error) throw error
  return data
}
export async function unshareReport(id) {
  const { error } = await supabase.rpc('report_unshare', { p_id: id })
  if (error) throw error
}
export async function deleteReport(id) {
  const { error } = await supabase.rpc('report_delete', { p_id: id })
  if (error) throw error
}

// Narasi AI (fase 2): server membaca snapshot report ini sendiri (RLS) lalu
// mengembalikan { summary, insights, plan } — TIDAK disimpan; tim meninjau dulu.
export async function generateNarrative(id) {
  const { texts } = await postJson('/api/report/narrative', { workspace_id: wsOrThrow(), report_id: id })
  return texts
}

// Halaman publik (anon): hanya isi report final yang tokennya cocok.
export async function getPublicReport(token) {
  const { data, error } = await supabase.rpc('report_public', { p_token: token })
  if (error) throw error
  return data
}
export const publicReportUrl = (token) => `${window.location.origin}/report?t=${token}`

// ── Pilihan periode (ringan: tanpa memuat baris pesanan / creatives) ────────
export async function listStoreMonths() {
  const { data, error } = await supabase.from('store_file_blobs').select('months')
    .eq('workspace_id', wsOrThrow())
  if (error) throw error
  return [...new Set((data || []).flatMap(r => r.months || []).filter(m => /^\d{4}-\d{2}$/.test(m)))].sort().reverse()
}
export async function adsDateBounds() {
  const imps = await listImports()
  const ds = imps.map(i => i.snapshot_date).filter(Boolean).sort()
  return ds.length ? { min: ds[0], max: ds[ds.length - 1] } : null
}

// ── Pengumpul data ──────────────────────────────────────────────────────────
// Username kreator: creatives lama sering tanpa akun — isi dari cache meta video,
// sama seperti GmvMaxContext.creativesEnriched.
async function enrichCreators(rows) {
  const ids = rows.filter(r => r.creativeType === 'Video' && r.videoId && !r.tiktokAccount).map(r => r.videoId)
  if (!ids.length) return rows
  const meta = await loadVideoMeta(ids).catch(() => ({}))
  return rows.map(r => {
    if (r.creativeType !== 'Video' || !r.videoId || r.tiktokAccount) return r
    const m = meta[r.videoId]
    const an = m?.authorName && m.authorName.trim() !== '@' ? m.authorName.trim() : null
    const name = m?.username || an
    return name ? { ...r, tiktokAccount: name } : r
  })
}
const productNameMap = (prods) => {
  const map = {}
  for (const p of prods) {
    const code = p.kode_produk || p.catalog?.productCode
    if (code) map[String(code).trim()] = p.name
  }
  return map
}
const soft = (p, fallback) => p.catch(() => fallback)

async function adsRowsFor(imports, start, end) {
  const ids = imports.filter(i => i.snapshot_date && i.snapshot_date >= start && i.snapshot_date <= end).map(i => i.id)
  if (!ids.length) return []
  return enrichCreators(await loadCreatives(ids))
}

/**
 * Bulanan Toko. `quadrantView` = buildRangeView bulan itu (dari QuadrantContext)
 * atau null. `onStep(teks)` untuk keterangan kemajuan di UI.
 */
export async function gatherStoreMonthly({ month, brandName, quadrantView = null, onStep = () => {} }) {
  const cur = monthRange(month), prv = monthRange(prevMonth(month))
  onStep('Memuat data Performa Toko… (bisa 20–80 detik)')
  const [store, imports, calcProducts, thresholds, actionLog, todoLogs] = await Promise.all([
    loadStore(),
    soft(listImports(), []),
    soft(listProducts(), []),
    soft(getThresholds(), null),
    soft(listActionLog({ limit: 2000 }), []),
    soft(loadTodoLog(`${addDays(cur.start, -1)}T00:00:00Z`), []),
  ])
  onStep('Memuat data GMV Max bulan ini…')
  const adsRows = await soft(adsRowsFor(imports, cur.start, cur.end), [])
  const adsDays = imports
    .filter(i => i.snapshot_date && i.snapshot_date >= prv.start && i.snapshot_date <= cur.end)
    .map(i => ({ date: i.snapshot_date, cost: +(i.totals?.cost || 0), revenue: +(i.totals?.revenue || 0), orders: +(i.totals?.orders || 0) }))
  onStep('Menyusun report…')
  return buildStoreMonthlySnapshot({
    brandName, builtAt: new Date().toISOString(), month,
    lines: store.lines || [], calcProducts, adsDays, adsRows, thresholds, actionLog,
    quadrant: quadrantView, todoLogs,
  })
}

/** Iklan GMV Max untuk rentang [start, end] (YYYY-MM-DD, inklusif). */
export async function gatherAds({ start, end, brandName, onStep = () => {} }) {
  const pr = prevRange(start, end)
  onStep('Memuat daftar snapshot GMV Max…')
  const [imports, calcProducts, thresholds, actionLog, todoLogs] = await Promise.all([
    listImports(),
    soft(listProducts(), []),
    soft(getThresholds(), null),
    soft(listActionLog({ limit: 2000 }), []),
    soft(loadTodoLog(`${addDays(start, -1)}T00:00:00Z`), []),
  ])
  onStep('Memuat creatives GMV Max… (bisa memakan waktu untuk rentang panjang)')
  const [rows, prevRows] = await Promise.all([adsRowsFor(imports, start, end), adsRowsFor(imports, pr.start, pr.end)])
  onStep('Menyusun report…')
  return buildAdsSnapshot({
    brandName, builtAt: new Date().toISOString(), start, end,
    rows, prevRows, calcProducts, productNames: productNameMap(calcProducts), thresholds, actionLog, todoLogs,
  })
}

/** Toko periode bebas [start, end] — dibanding rentang sama panjang sebelumnya. */
export async function gatherStoreCustom({ start, end, brandName, quadrantView = null, onStep = () => {} }) {
  const pr = prevRange(start, end)
  onStep('Memuat data Performa Toko… (bisa 20–80 detik)')
  const [store, imports, calcProducts, thresholds, actionLog, todoLogs] = await Promise.all([
    loadStore(),
    soft(listImports(), []),
    soft(listProducts(), []),
    soft(getThresholds(), null),
    soft(listActionLog({ limit: 2000 }), []),
    soft(loadTodoLog(`${addDays(start, -1)}T00:00:00Z`), []),
  ])
  onStep('Memuat data GMV Max periode ini…')
  const adsRows = await soft(adsRowsFor(imports, start, end), [])
  const adsDays = imports
    .filter(i => i.snapshot_date && i.snapshot_date >= pr.start && i.snapshot_date <= end)
    .map(i => ({ date: i.snapshot_date, cost: +(i.totals?.cost || 0), revenue: +(i.totals?.revenue || 0), orders: +(i.totals?.orders || 0) }))
  onStep('Menyusun report…')
  return buildStoreCustomSnapshot({
    brandName, builtAt: new Date().toISOString(), start, end,
    lines: store.lines || [], calcProducts, adsDays, adsRows, thresholds, actionLog,
    quadrant: quadrantView, todoLogs,
  })
}

// Campaign yang bisa dilaporkan: punya periode bertanggal lengkap & varian.
export async function listReportableCampaigns() {
  const list = await listCampaigns()
  return list
    .map(c => ({ c, span: periodSpan(campaignPeriods(c).filter(p => p.start && p.end)) }))
    .filter(x => x.span.start && x.span.end && (x.c.items || []).length)
    .sort((a, b) => b.span.start.localeCompare(a.span.start))
}

/** Report Campaign — hasil aktual SKU campaign di periode efektifnya. */
export async function gatherCampaign({ campaign, brandName, onStep = () => {} }) {
  const span = periodSpan(campaignPeriods(campaign).filter(p => p.start && p.end))
  onStep('Memuat data Performa Toko… (bisa 20–80 detik)')
  const [store, imports, calcProducts, thresholds, actionLog, todoLogs] = await Promise.all([
    loadStore(),
    soft(listImports(), []),
    listProducts(),
    soft(getThresholds(), null),
    soft(listActionLog({ limit: 2000 }), []),
    soft(loadTodoLog(`${addDays(span.start, -1)}T00:00:00Z`), []),
  ])
  onStep('Memuat data GMV Max rentang campaign…')
  const adsRows = await soft(adsRowsFor(imports, span.start, span.end), [])
  onStep('Menyusun report…')
  return buildCampaignSnapshot({
    brandName, builtAt: new Date().toISOString(), campaign,
    lines: store.lines || [], calcProducts, adsRows, thresholds, actionLog, todoLogs,
  })
}
