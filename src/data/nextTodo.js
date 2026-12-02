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
      .select('todo_key, status, snoozed_until, snooze_count, snooze_reason, snoozed_by_name, escalated_at, resolved_at, resolved_by_name, outcome')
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
