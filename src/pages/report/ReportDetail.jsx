// Satu report: panel kiri (halaman, teks, kunci, link baca-saja, cetak) +
// dokumen A4 di kanan. Teks tim bisa diubah selagi draft; report yang dikunci
// baru bisa dibagikan lewat link (pola Pikat: GENERATED = terkunci).
import { useEffect, useState } from 'react'
import { ArrowLeft, Printer, Lock, Unlock, Save, Link2, Copy, Trash2, Check, AlertTriangle, Ban, Sparkles, Presentation, Wand2 } from 'lucide-react'
import { Button, Badge, HeaderSlot, Skeleton } from '../../components/ui'
import { confirmDialog } from '../../components/ui/feedback'
import ReportDocument from '../../components/report/ReportDocument'
import {
  getReport, updateReport, setReportStatus, shareReport, unshareReport, deleteReport, generateNarrative,
  friendlyReportError, publicReportUrl,
} from '../../data/reports'
import { loadMyAccess } from '../../data/nextTodo'
import { DOC_PAGES, REPORT_TYPES, cleanShow, cleanTexts } from '../../utils/reportSnapshot'
import { StatusBadge } from './ReportList'
import { buildDrafts } from '../../utils/reportDrafts'

const sameTexts = (a, b) => JSON.stringify(cleanTexts(a)) === JSON.stringify(cleanTexts(b))

export default function ReportDetail({ id, onBack }) {
  const [rep, setRep] = useState(null)
  const [texts, setTexts] = useState(null)
  const [access, setAccess] = useState({ canWrite: false })
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState('')
  const [copied, setCopied] = useState(false)
  const [aiNote, setAiNote] = useState('')

  const apply = (r, { prefill = false } = {}) => {
    if (!r) { setErr('Report tidak ditemukan (mungkin sudah dihapus).'); return }
    setRep(r)
    const t = cleanTexts(r.texts)
    // Report draft yang teksnya masih kosong (mis. dibuat sebelum ada draft
    // otomatis): isi editor dengan draft sistem — belum tersimpan sampai Simpan.
    if (prefill && r.status === 'draft' && !(t.summary || t.insights || t.plan).trim()) {
      setTexts({ ...t, ...buildDrafts(r.snapshot) })
      setAiNote('Draft otomatis dari sistem dimasukkan — tinjau, sunting bila perlu, lalu Simpan teks.')
    } else setTexts(t)
  }
  useEffect(() => {
    let alive = true
    getReport(id).then(r => { if (alive) apply(r, { prefill: true }) }).catch(e => { if (alive) setErr(friendlyReportError(e)) })
    loadMyAccess().then(a => { if (alive) setAccess(a) }).catch(() => {})
    return () => { alive = false }
  }, [id])

  if (err && !rep) return (
    <div className="px-4 sm:px-6 pb-8">
      <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={onBack}>Semua report</Button>
      <p className="mt-4 text-sm text-amber-500">{err}</p>
    </div>
  )
  if (!rep) return (
    <div className="px-4 sm:px-6 pb-8 grid lg:grid-cols-[260px_1fr] gap-5">
      <Skeleton className="h-64" /><Skeleton className="h-[600px]" />
    </div>
  )

  const isDraft = rep.status === 'draft'
  const canEdit = access.canWrite && isDraft
  const dirty = !sameTexts(texts, rep.texts)
  const show = cleanShow(rep.show)
  const url = rep.share_token ? publicReportUrl(rep.share_token) : ''

  async function run(label, fn) {
    setBusy(label); setErr(null)
    try { await fn(); apply(await getReport(id)) } catch (e) { setErr(friendlyReportError(e)) } finally { setBusy('') }
  }
  const saveTexts = () => run('save', () => updateReport(id, { texts: cleanTexts(texts) }))
  const toggle = (pid) => run('show', () => updateReport(id, { show: { ...show, [pid]: !show[pid] } }))
  const lock = () => run('lock', async () => {
    if (dirty) await updateReport(id, { texts: cleanTexts(texts) })
    await setReportStatus(id, 'final')
  })
  const unlock = () => run('unlock', () => setReportStatus(id, 'draft'))
  // Draft aturan (tanpa AI) — ditulis ulang dari snapshot, Catatan tak disentuh.
  const fillRules = async () => {
    const cur = cleanTexts(texts)
    if ((cur.summary || cur.insights || cur.plan).trim() &&
      !(await confirmDialog({ title: 'Ganti teks dengan draft otomatis?', message: 'Ringkasan, Hal penting, dan Rencana diganti dengan draft dari sistem. Catatan tidak disentuh.', confirmLabel: 'Ganti teks' }))) return
    setTexts({ ...cur, ...buildDrafts(rep.snapshot) })
    setAiNote('Draft otomatis dimasukkan — tinjau, sunting bila perlu, lalu Simpan teks.')
  }
  // Narasi AI: hasil masuk ke editor (belum tersimpan) — tim meninjau lalu Simpan.
  const fillAi = async () => {
    const cur = cleanTexts(texts)
    if ((cur.summary || cur.insights || cur.plan).trim() &&
      !(await confirmDialog({ title: 'Ganti teks dengan draft AI?', message: 'Ringkasan, Hal penting, dan Rencana diganti dengan draft dari AI. Catatan tidak disentuh.', confirmLabel: 'Ganti teks' }))) return
    setBusy('ai'); setErr(null); setAiNote('')
    try {
      const t = await generateNarrative(id)
      setTexts({ ...cur, summary: t.summary || cur.summary, insights: t.insights || cur.insights, plan: t.plan || cur.plan })
      setAiNote('Draft AI dimasukkan — periksa angka & nama, sunting bila perlu, lalu Simpan teks.')
    } catch (e) { setErr(friendlyReportError(e)) } finally { setBusy('') }
  }
  const share = () => run('share', () => shareReport(id))
  const unshare = async () => {
    if (!(await confirmDialog({ title: 'Cabut link baca-saja?', message: 'Brand yang memegang link lama tidak bisa membukanya lagi.', confirmLabel: 'Cabut link', danger: true }))) return
    run('unshare', () => unshareReport(id))
  }
  const remove = async () => {
    if (!(await confirmDialog({ title: `Hapus report "${rep.name}"?`, message: 'Tindakan ini tidak bisa dibatalkan dan link brand ikut mati.', confirmLabel: 'Hapus report', danger: true }))) return
    setBusy('delete')
    try { await deleteReport(id); onBack() } catch (e) { setErr(friendlyReportError(e)); setBusy('') }
  }
  // PPT disusun di browser dari snapshot + teks yang sedang tampil (pptxgenjs
  // dimuat saat diklik saja — ±400 KB, tak membebani halaman lain).
  const downloadPpt = async () => {
    setBusy('ppt'); setErr(null)
    try {
      const [{ default: Pptx }, { buildReportDeck, deckFileName }] = await Promise.all([import('pptxgenjs'), import('../../utils/reportPpt')])
      await buildReportDeck(Pptx, rep, texts).writeFile({ fileName: deckFileName(rep.name) })
    } catch (e) { setErr(`Gagal menyusun PPT: ${e?.message || e}`) } finally { setBusy('') }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* izin clipboard ditolak */ }
  }

  return (
    <div className="px-4 sm:px-6 pb-8">
      <HeaderSlot>
        <Button icon={Presentation} onClick={downloadPpt} disabled={busy === 'ppt'}>{busy === 'ppt' ? 'Menyusun…' : 'Unduh PPT'}</Button>
        <Button icon={Printer} onClick={() => window.print()}>Cetak / PDF</Button>
      </HeaderSlot>

      <div className="flex items-center gap-2 flex-wrap mb-4 no-print">
        <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={onBack}>Semua report</Button>
        <span className="text-ink-faint">/</span>
        <p className="font-semibold text-ink-strong truncate">{rep.name}</p>
        <StatusBadge status={rep.status} />
        <Badge tone={rep.report_type === 'ads_gmvmax' ? 'violet' : 'blue'} outline>{REPORT_TYPES[rep.report_type]?.label}</Badge>
      </div>

      <div className="grid lg:grid-cols-[260px_minmax(0,1fr)] gap-5 items-start">
        <aside className="space-y-4 lg:sticky lg:top-4 no-print">
          <div className="bg-surface rounded-xl border border-line/10 shadow-card p-4 space-y-3">
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide">Status</p>
            {isDraft ? (
              <>
                <p className="text-xs text-ink-faint">Draft: teks tim bisa diubah langsung di dokumen. Kunci report sebelum dikirim ke brand.</p>
                {access.canWrite && <>
                  <Button className="w-full" icon={Wand2} onClick={fillRules} disabled={!!busy}>Isi ulang draft otomatis</Button>
                  <Button className="w-full" variant="soft" tone="violet" icon={Sparkles} onClick={fillAi} disabled={!!busy}>{busy === 'ai' ? 'AI sedang menulis… (±20 dtk)' : 'Tulis ulang dengan AI'}</Button>
                  {aiNote && <p className="text-[11px] text-violet-400">{aiNote}</p>}
                  <Button className="w-full" icon={Save} onClick={saveTexts} disabled={!dirty || !!busy}>{busy === 'save' ? 'Menyimpan…' : dirty ? 'Simpan teks' : 'Teks tersimpan'}</Button>
                  <Button className="w-full" variant="primary" icon={Lock} onClick={lock} disabled={!!busy}>{busy === 'lock' ? 'Mengunci…' : 'Kunci report'}</Button>
                </>}
              </>
            ) : (
              <>
                <p className="text-xs text-ink-faint">Dikunci {rep.finalized_at ? new Date(rep.finalized_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : ''}. Teks tak bisa diubah; angka selalu beku.</p>
                {access.canWrite && <Button className="w-full" icon={Unlock} onClick={unlock} disabled={!!busy}>{busy === 'unlock' ? 'Membuka…' : 'Buka kunci'}</Button>}
              </>
            )}
            {!access.canWrite && <p className="text-[11px] text-ink-faint">Peran kamu viewer — hanya bisa melihat & mencetak.</p>}
          </div>

          <div className="bg-surface rounded-xl border border-line/10 shadow-card p-4 space-y-2.5">
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide flex items-center gap-1.5"><Link2 className="w-3.5 h-3.5" /> Link baca-saja</p>
            {isDraft ? (
              <p className="text-xs text-ink-faint">{rep.share_token ? 'Link sudah ada tapi tidak bisa dibuka selama report dibuka kuncinya.' : 'Kunci report dulu untuk membuat link untuk brand/client.'}</p>
            ) : rep.share_token ? (
              <>
                <input readOnly value={url} onFocus={e => e.target.select()} aria-label="Link baca-saja"
                  className="w-full h-8 px-2 rounded-lg border border-line/10 bg-fill/5 text-[11px] text-ink" />
                <div className="flex gap-2">
                  <Button size="sm" className="flex-1" icon={copied ? Check : Copy} onClick={copy}>{copied ? 'Tersalin' : 'Salin'}</Button>
                  {access.canWrite && <Button size="sm" variant="danger" icon={Ban} onClick={unshare} disabled={!!busy}>Cabut</Button>}
                </div>
                <p className="text-[11px] text-ink-faint">Siapa pun yang memegang link bisa membuka report ini tanpa login.</p>
              </>
            ) : access.canWrite ? (
              <Button size="sm" className="w-full" icon={Link2} onClick={share} disabled={!!busy}>{busy === 'share' ? 'Membuat…' : 'Buat link'}</Button>
            ) : <p className="text-xs text-ink-faint">Belum dibagikan.</p>}
          </div>

          <div className="bg-surface rounded-xl border border-line/10 shadow-card p-4">
            <p className="text-xs font-semibold text-ink-muted uppercase tracking-wide mb-2">Halaman</p>
            <div className="space-y-1">
              {DOC_PAGES.map(pg => {
                const na = pg.id === 'lampVideo' && !rep.snapshot?.appendix?.videos
                return (
                  <label key={pg.id} className={`flex items-center gap-2 text-[13px] ${canEdit && !na ? 'cursor-pointer text-ink' : 'text-ink-faint'}`}>
                    <input type="checkbox" checked={show[pg.id] && !na} disabled={!canEdit || na || !!busy} onChange={() => toggle(pg.id)} />
                    <span>{pg.label}{na ? ' (tak ada data)' : ''}</span>
                  </label>
                )
              })}
            </div>
            {!canEdit && <p className="text-[11px] text-ink-faint mt-2">Pilihan halaman bisa diubah selagi draft.</p>}
          </div>

          {access.canWrite && (
            <Button className="w-full" variant="danger" icon={Trash2} onClick={remove} disabled={!!busy}>{busy === 'delete' ? 'Menghapus…' : 'Hapus report'}</Button>
          )}
          {err && <p className="text-xs text-amber-500 flex gap-1.5"><AlertTriangle className="w-4 h-4 flex-shrink-0" />{err}</p>}
        </aside>

        <ReportDocument report={rep} texts={texts} edit={canEdit} onTextsChange={setTexts} />
      </div>
    </div>
  )
}
