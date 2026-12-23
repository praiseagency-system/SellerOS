// Spark Binding (Execute Layer E1) — sisi browser.
// Alur: pratinjau kode (info, read-only) → createApproval SPARK_BIND →
// setelah APPROVED → executeSparkBind (proxy execute) → update baris approval
// EXECUTED/FAILED + jurnal [AUTO] hasil eksekusi ke Log Optimasi.
import { supabase } from '../lib/supabase'
import { postJson as post } from '../lib/apiClient'
import { getCurrentWorkspaceId } from '../utils/workspace'
import { getConnection } from './tiktokConnection'
import { addActionLog } from './gmvmaxActionLog'
import { createApproval, decideApproval } from './gmvmaxApprovals'
import { playFromInfo } from '../utils/sparkPlay'

// Koneksi + advertiser aktif workspace (token dibaca via RLS owner).
async function requireConn() {
  const conn = await getConnection()
  // Token tak lagi terbaca browser (diselesaikan server) — keberadaan
  // BARIS koneksi yang menandakan tersambung, bukan ada-tidaknya token.
  if (!conn?.workspace_id) throw new Error('TikTok Ads belum tersambung untuk workspace ini.')
  if (!conn?.advertiser_id) throw new Error('Advertiser belum dipilih (Pengaturan → Integrasi).')
  return conn
}

// Pratinjau video dari auth code — TIDAK mengikat apa pun.
export async function fetchSparkInfo(authCode) {
  const conn = await requireConn()
  const { info } = await post('/api/gmvmax/tt-video', {
    workspace_id: conn.workspace_id, advertiser_id: conn.advertiser_id, op: 'info', auth_code: authCode,
  })
  return info // { item_id?, item_info?/video_info?, ... } — bentuk penuh dari TikTok
}

// Link MP4 untuk memutar video kode spark di dalam aplikasi (embed TikTok
// menolak video ber-keranjang kuning). READ-ONLY, sama seperti pratinjau.
export async function fetchSparkPlay(authCode, videoId) {
  const play = playFromInfo(await fetchSparkInfo(authCode), videoId)
  if (!play.ok) throw new Error(play.error_description)
  return play
}

// Link MP4 dari ID video. null = TikTok belum membuka video ini untuk toko kita
// (biasanya video affiliate yang kreatornya belum memberi kode spark).
export async function fetchVideoPlay(videoId, productId = null) {
  // Bukan requireConn(): server yang memeriksa koneksi & keanggotaan.
  const wsId = getCurrentWorkspaceId()
  if (!wsId) throw new Error('Workspace tidak aktif.')
  const { play } = await post('/api/gmvmax/tt-video', {
    workspace_id: wsId, op: 'play', video_id: String(videoId), ...(productId ? { product_id: String(productId) } : {}),
  })
  return play || null
}

// Daftar Spark posts ter-otorisasi ke ad account (sumber kebenaran ikatan).
export async function fetchSparkList({ page = 1, keyword = null } = {}) {
  const conn = await requireConn()
  const { list } = await post('/api/gmvmax/tt-video', {
    workspace_id: conn.workspace_id, advertiser_id: conn.advertiser_id, op: 'list', page,
    ...(keyword ? { keyword } : {}),
  })
  return list // { list: [...], page_info: {...} }
}

// Eksekusi SPARK_BIND untuk baris approval APPROVED. Mengembalikan hasil dan
// meng-update baris approval (EXECUTED/FAILED + execution_result).
export async function executeSparkBind(approvalRow) {
  const wsId = getCurrentWorkspaceId()
  if (!wsId) throw new Error('Workspace tidak aktif.')
  const conn = await requireConn()
  const authCode = approvalRow?.proposed_value?.auth_code
  if (!authCode) throw new Error('Approval tidak membawa auth_code.')

  let result = null, failMsg = null
  try {
    result = await post('/api/gmvmax/execute', {
      workspace_id: conn.workspace_id,
      action_type: 'SPARK_BIND',
      approval_id: approvalRow.id,
      params: {
        advertiser_id: conn.advertiser_id,
        auth_code: authCode,
        item_id: approvalRow?.target?.video_id || null,
        ...(approvalRow?.proposed_value?.original_post_auth_code
          ? { original_post_auth_code: approvalRow.proposed_value.original_post_auth_code } : {}),
      },
    })
  } catch (e) { failMsg = e.message }

  const status = failMsg ? 'FAILED' : 'EXECUTED'
  await supabase.from('gmvmax_approvals')
    .update({
      status, executed_at: new Date().toISOString(),
      execution_result: failMsg ? { error: failMsg } : { apply: result.apply_result, read_back: result.read_back },
    })
    .eq('id', approvalRow.id).eq('workspace_id', wsId)

  // Jurnal hasil eksekusi (pelengkap entri "Disetujui" dari decideApproval).
  try {
    const rb = result?.read_back
    await addActionLog({
      videoId: approvalRow?.target?.video_id || rb?.item_id || null,
      videoTitle: approvalRow?.target?.video_title || null,
      actionTag: 'SPARK_BIND',
      body: failMsg
        ? `[AUTO] Eksekusi GAGAL: Daftarkan kode spark · ${failMsg}`
        : `[AUTO] Dieksekusi: kode spark terikat ke advertiser ${conn.advertiser_id}${rb?.item_id ? ` · video ${rb.item_id}` : ''}${rb?.verified === true ? ' · read-back COCOK ✓' : rb?.verified === false ? ' · read-back BELUM terlihat (cek daftar)' : ''}`,
    })
  } catch { /* log gagal tak mengubah hasil */ }

  if (failMsg) { const e = new Error(failMsg); e.failed = true; throw e }

  // Video ini juga ada di kotak "Kode dari Pikat" (mis. diikat lewat "Tambah kode")
  // → tandai BOUND supaya kotak tak lagi menawarkannya sebagai "siap diikat".
  // Pelengkap saja: status ke Pikat sudah dihitung dari approval EXECUTED.
  const vid = approvalRow?.target?.video_id || result?.read_back?.item_id
  if (vid) {
    try {
      await supabase.from('pikat_spark_inbox')
        .update({ status: 'BOUND', approval_id: approvalRow.id, decided_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('workspace_id', wsId).eq('video_id', String(vid)).in('status', ['NEW', 'READY'])
    } catch { /* kotak gagal diperbarui tak mengubah hasil ikat */ }
  }
  return result
}

// ── Jalur LANGSUNG (tanpa mampir 🔔) — untuk aksi yang dipicu user sendiri ──
// Audit tetap utuh: baris approval dibuat lalu diputuskan APPROVED atas nama
// user (kill switch tetap dicek di createApproval/decideApproval), eksekusi +
// read-back + log otomatis sama persis dengan jalur antrean.
// Ajukan ikatan ke 🔔 TANPA langsung menyetujui — dipakai kotak Kode dari Pikat
// (keputusan user 29 Sep 2026: ikatan dari Pikat lewat lonceng). Eksekusi terjadi
// saat approval disetujui di 🔔 (ApprovalBell → executeSparkBind).
export async function proposeSparkBind({ authCode, videoId = null, videoTitle = '', author = '', source = 'PIKAT', reason = null }) {
  return createApproval({
    actionType: 'SPARK_BIND',
    target: { video_id: videoId, video_title: videoTitle || `kode …${authCode.slice(-6)}`, author },
    currentValue: { terikat: 'belum' },
    proposedValue: { terikat: 'ya', auth_code: authCode },
    reason: reason || 'Ikat Spark post ke ad account.',
    evidence: videoId ? { item_id: videoId } : null,
    source, risk: 'LOW',
  })
}

// `source` 'PIKAT' = kode ditarik dari Pikat (kotak "Kode dari Pikat"), bukan tempel manual.
export async function bindSparkNow({ authCode, videoId = null, videoTitle = '', author = '', source = 'MANUAL', reason = null }) {
  const row = await createApproval({
    actionType: 'SPARK_BIND',
    target: { video_id: videoId, video_title: videoTitle || `kode …${authCode.slice(-6)}`, author },
    currentValue: { terikat: 'belum' },
    proposedValue: { terikat: 'ya', auth_code: authCode },
    reason: reason || (videoTitle ? `Ikat video "${videoTitle.slice(0, 80)}" ke ad account (langsung).` : 'Ikat Spark post ke ad account (langsung).'),
    evidence: videoId ? { item_id: videoId } : null,
    source, risk: 'LOW',
  })
  const approved = await decideApproval(row.id, 'APPROVED')
  const result = await executeSparkBind(approved)
  return { ...result, approval_id: approved.id }
}

export async function unbindSparkNow({ videoId, videoTitle = '' }) {
  const row = await createApproval({
    actionType: 'SPARK_UNBIND',
    target: { video_id: videoId, video_title: videoTitle },
    currentValue: { terikat: 'ya' },
    proposedValue: { terikat: 'lepas' },
    reason: 'Lepas ikatan Spark post dari ad account (langsung).',
    source: 'MANUAL', risk: 'MEDIUM',
  })
  const approved = await decideApproval(row.id, 'APPROVED')
  return executeSparkUnbind(approved)
}

// Eksekusi SPARK_UNBIND untuk baris approval APPROVED.
export async function executeSparkUnbind(approvalRow) {
  const wsId = getCurrentWorkspaceId()
  if (!wsId) throw new Error('Workspace tidak aktif.')
  const conn = await requireConn()
  const itemId = approvalRow?.target?.video_id
  if (!itemId) throw new Error('Approval tidak membawa video_id.')

  let result = null, failMsg = null
  try {
    result = await post('/api/gmvmax/execute', {
      workspace_id: conn.workspace_id,
      action_type: 'SPARK_UNBIND',
      approval_id: approvalRow.id,
      params: { advertiser_id: conn.advertiser_id, item_id: itemId },
    })
  } catch (e) { failMsg = e.message }

  const status = failMsg ? 'FAILED' : 'EXECUTED'
  await supabase.from('gmvmax_approvals')
    .update({
      status, executed_at: new Date().toISOString(),
      execution_result: failMsg ? { error: failMsg } : { apply: result.apply_result, read_back: result.read_back },
    })
    .eq('id', approvalRow.id).eq('workspace_id', wsId)

  try {
    await addActionLog({
      videoId: itemId,
      videoTitle: approvalRow?.target?.video_title || null,
      actionTag: 'SPARK_UNBIND',
      body: failMsg
        ? `[AUTO] Eksekusi GAGAL: Lepas ikatan spark · ${failMsg}`
        : `[AUTO] Dieksekusi: ikatan spark video ${itemId} dilepas dari advertiser ${conn.advertiser_id}${result?.read_back?.verified === true ? ' · read-back COCOK ✓' : ''}`,
    })
  } catch { /* log gagal tak mengubah hasil */ }

  if (failMsg) { const e = new Error(failMsg); e.failed = true; throw e }
  return result
}
