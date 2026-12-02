// Narasi AI Report (fase 2) — Vercel serverless. Satu panggilan model yang
// menulis Ringkasan, Hal penting, dan Rencana dari SNAPSHOT BEKU report.
//
// Kontrak body: { workspace_id, report_id } → { texts: { summary, insights, plan } }
//
// • Snapshot dibaca dari DB ATAS NAMA pemanggil (RLS: hanya anggota workspace),
//   bukan dikirim browser — model hanya melihat angka yang memang tersimpan.
// • Hanya penulis (owner/editor, can_ws_write) dan hanya report draft: hasilnya
//   untuk disunting lalu disimpan lewat report_update, jadi viewer tak perlu
//   membelanjakan kuota model.
// • TIDAK menulis DB. Penyimpanan tetap lewat RPC report_update setelah ditinjau.
//
// Model & gateway sama dengan AI Assistant (ANTHROPIC_BASE_URL/AUTH_TOKEN,
// ASSISTANT_MODEL). Pola: src/lib/reports/ai-narrative.ts Pikat.
import Anthropic from '@anthropic-ai/sdk'
import { guard, parseBody } from '../_lib/guard.js'
import { restGet, restWrite } from '../_lib/assistant/rest.js'
import { buildNarrativePrompt, parseNarrativeJson } from '../../src/utils/reportNarrative.js'

const MODEL = (process.env.ASSISTANT_MODEL || '').trim() || 'claude-haiku-4-5'
const UUID = /^[0-9a-f-]{36}$/i

export default async function handler(req, res) {
  // Satu panggilan model per klik — 6/menit/user cukup untuk "coba lagi".
  const auth = await guard(req, res, { limit: 6, windowMs: 60_000 })
  if (!auth) return

  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    res.status(503).json({ error: 'ai_unconfigured', error_description: 'AI belum dikonfigurasi (ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN belum di-set).' })
    return
  }

  const body = parseBody(req)
  const workspaceId = String(body.workspace_id || '')
  const reportId = String(body.report_id || '')
  if (!UUID.test(workspaceId) || !UUID.test(reportId)) {
    res.status(400).json({ error: 'invalid_request', error_description: 'workspace_id / report_id tidak valid.' }); return
  }

  let report
  try {
    const [rows, canWrite] = await Promise.all([
      restGet(auth.token, `reports?id=eq.${reportId}&workspace_id=eq.${workspaceId}&select=status,snapshot&limit=1`),
      restWrite(auth.token, 'rpc/can_ws_write', 'POST', { ws: workspaceId }),
    ])
    report = Array.isArray(rows) ? rows[0] : null
    if (!report) { res.status(404).json({ error: 'not_found', error_description: 'Report tidak ditemukan untuk akun ini.' }); return }
    if (canWrite !== true) { res.status(403).json({ error: 'forbidden', error_description: 'Peran kamu hanya bisa melihat (viewer).' }); return }
  } catch (e) {
    res.status(502).json({ error: 'report_lookup_failed', error_description: String(e?.message || e).slice(0, 200) }); return
  }
  if (report.status !== 'draft') {
    res.status(409).json({ error: 'report_final', error_description: 'Report sudah dikunci — buka kunci dulu untuk mengisi teks.' }); return
  }

  const t0 = Date.now()
  try {
    const client = new Anthropic()
    // Streaming lalu dirakit: wajib untuk gateway 9router (lihat api/assistant/chat.js).
    const response = await client.messages
      .stream({ model: MODEL, max_tokens: 2000, messages: [{ role: 'user', content: buildNarrativePrompt(report.snapshot) }] })
      .finalMessage()
    const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('\n')
    const texts = parseNarrativeJson(text, report.snapshot)
    console.log('[report-narrative]', JSON.stringify({ ws: workspaceId, ms: Date.now() - t0, stop: response.stop_reason, ok: !!texts }))
    if (!texts) { res.status(502).json({ error: 'unreadable', error_description: 'Jawaban AI tidak terbaca. Coba lagi.' }); return }
    res.status(200).json({ texts })
  } catch (e) {
    console.error('[report-narrative] error', e?.message || e)
    const desc = e instanceof Anthropic.APIError ? `AI error (${e.status})` : 'Terjadi kesalahan internal.'
    res.status(500).json({ error: 'narrative_failed', error_description: desc })
  }
}
