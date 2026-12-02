// Next To-do — keadaan tunda/selesai per workspace (todo_states, migrasi 0070).
// Tabelnya hanya bisa DIBACA browser; semua tindakan lewat RPC todo_act yang
// menjaga aturan tunda ke-3 → naik ke Owner. Aturan to-do-nya sendiri ada di
// utils/nextTodo.js (murni).
import { supabase } from '../lib/supabase'
import { getCurrentWorkspaceId } from '../utils/workspace'
import { OPEN_STATUSES } from './pikatSpark'

const wsOrThrow = () => {
  const wsId = getCurrentWorkspaceId()
  if (!wsId) throw new Error('Workspace tidak aktif.')
  return wsId
}

// Keadaan untuk kunci-kunci yang sedang dihitung. Per 100 kunci supaya URL
// PostgREST tetap pendek; kunci lama yang kondisinya sudah hilang tak dibaca.
export async function loadTodoStates(keys) {
  const wsId = wsOrThrow()
  const uniq = [...new Set(keys)]
  const out = []
  for (let i = 0; i < uniq.length; i += 100) {
    const { data, error } = await supabase.from('todo_states')
      .select('*')   // '*' : kolom 0071 (recheck_note) ikut bila sudah ada, tanpa memecahkan 0070
      .eq('workspace_id', wsId).in('todo_key', uniq.slice(i, i + 100))
    if (error) throw error
    out.push(...(data || []))
  }
  return out
}

// Selesai (detail = hasil) / Tunda (detail = alasan). Mengembalikan
// { result: 'resolved' | 'snoozed' | 'escalated', state }.
export async function actOnTodo(todo, action, detail, name = '') {
  const { data, error } = await supabase.rpc('todo_act', {
    p_ws: wsOrThrow(), p_key: todo.key, p_action: action, p_detail: detail,
    p_title: todo.title || '', p_tab: todo.tab || '', p_kind: todo.kind || '', p_name: name || '',
  })
  if (error) throw new Error(friendly(error.message))
  return data
}

function friendly(msg = '') {
  if (/owner only/.test(msg)) return 'To-do ini sudah naik ke Owner — hanya Owner yang boleh menundanya.'
  if (/not authorized/.test(msg)) return 'Peran kamu hanya bisa melihat (viewer).'
  if (/todo_act|does not exist|schema cache/.test(msg)) return 'Fitur belum aktif: migrasi 0070 belum dijalankan di Supabase.'
  return msg || 'Belum tersimpan. Coba lagi.'
}

// Peran sendiri di workspace ini (fungsi 0052, sudah di-grant ke authenticated).
export async function loadMyAccess() {
  const wsId = wsOrThrow()
  const [w, o] = await Promise.all([
    supabase.rpc('can_ws_write', { ws: wsId }),
    supabase.rpc('is_ws_owner', { ws: wsId }),
  ])
  return { canWrite: w.data === true, isOwner: o.data === true }
}

// Kode spark Pikat yang masih menunggu keputusan tim Ads — baca ringan saja
// (listInbox() ikut menyelaraskan status dengan antrean 🔔, tak perlu di sini).
export async function loadPikatOpen() {
  const { data, error } = await supabase.from('pikat_spark_inbox')
    .select('id, status, first_seen_at, recorded_at')
    .eq('workspace_id', wsOrThrow()).in('status', OPEN_STATUSES).limit(1000)
  if (error) throw error
  return data || []
}

export const TODO_EVENT = 'todo:changed'
export const emitTodoChanged = () => { try { window.dispatchEvent(new CustomEvent(TODO_EVENT)) } catch { /* SSR/tes */ } }

// ── Fase 2 (migrasi 0071) ────────────────────────────────────────────────────
// Daftar "Tugas hari ini" milik sendiri; null bila belum ada.
export async function loadMyDaily(day, userId) {
  const { data, error } = await supabase.from('todo_daily').select('tasks, day')
    .eq('workspace_id', wsOrThrow()).eq('user_id', userId).eq('day', day).maybeSingle()
  if (error) throw error
  return data ? data.tasks || [] : null
}
// Simpan sekali; bila sudah ada, server mengembalikan yang lama (dibekukan).
export async function saveMyDaily(day, tasks) {
  const { data, error } = await supabase.rpc('todo_daily_save', { p_ws: wsOrThrow(), p_day: day, p_tasks: tasks })
  if (error) throw error
  return data || []
}

// Log kerja sejak tanggal tertentu (Rekap). Maks 5000 baris, terbaru dulu.
export async function loadTodoLog(sinceIso) {
  const out = []
  for (let from = 0; from < 5000; from += 1000) {
    const { data, error } = await supabase.from('todo_log').select('*')
      .eq('workspace_id', wsOrThrow()).gte('created_at', sinceIso)
      .order('created_at', { ascending: false }).range(from, from + 999)
    if (error) throw error
    out.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return out
}
export async function loadDailyLists(sinceDay) {
  const { data, error } = await supabase.from('todo_daily').select('user_id, day, tasks')
    .eq('workspace_id', wsOrThrow()).gte('day', sinceDay).limit(5000)
  if (error) throw error
  return data || []
}

// Log Selesai yang belum punya hasil cek, 8–60 hari terakhir.
export async function loadPendingChecks(now = Date.now()) {
  const DAY = 86400000
  const { data, error } = await supabase.from('todo_log')
    .select('id, todo_key, detail, user_name, created_at, check_result')
    .eq('workspace_id', wsOrThrow()).eq('action', 'selesai').eq('check_result', '')
    .gte('created_at', new Date(now - 60 * DAY).toISOString())
    .lte('created_at', new Date(now - 7 * DAY).toISOString())
    .limit(500)
  if (error) throw error
  return data || []
}
export async function saveCheck(logId, result, { before = null, after = null, note = '' } = {}) {
  const { data, error } = await supabase.rpc('todo_check_save', {
    p_ws: wsOrThrow(), p_log_id: logId, p_result: result, p_before: before, p_after: after, p_note: note,
  })
  if (error) throw error
  return data === true
}

// Omzet video per rentang hari (snapshot GMV Max) — bahan cek "omzet naik".
// ranges: { before: [from, to], after: [from, to] } (YYYY-MM-DD inklusif).
// Hasil: { before, after } — null bila hari bersnapshot < 5 di jendela itu.
export async function videoRevenueWindows(videoId, ranges) {
  const wsId = wsOrThrow()
  const from = ranges.before[0], to = ranges.after[1]
  const { data: imps, error: e1 } = await supabase.from('gmvmax_imports')
    .select('id, snapshot_date').eq('workspace_id', wsId).eq('is_current', true)
    .gte('snapshot_date', from).lte('snapshot_date', to)
  if (e1) throw e1
  const dayOf = new Map((imps || []).map(i => [i.id, i.snapshot_date]))
  const sum = { before: 0, after: 0 }
  if (dayOf.size) {
    const { data, error } = await supabase.from('gmvmax_creatives').select('import_id, gross_revenue')
      .in('import_id', [...dayOf.keys()]).eq('video_id', String(videoId)).limit(5000)
    if (error) throw error
    for (const c of data || []) {
      const d = dayOf.get(c.import_id)
      const w = d >= ranges.after[0] ? 'after' : d <= ranges.before[1] ? 'before' : null
      if (w) sum[w] += Number(c.gross_revenue) || 0
    }
  }
  const days = (w) => [...dayOf.values()].filter(d => d >= ranges[w][0] && d <= ranges[w][1]).length
  return { before: days('before') >= 5 ? sum.before : null, after: days('after') >= 5 ? sum.after : null }
}
