// Popup "Tugas hari ini" — maks. 10 tugas per orang, jam 09–19 WIB.
// Meniru DailyTaskModal Pikat: daftar → fokus satu tugas → selesai.
//   • muncul sekali per hari; sesudah ditutup hanya muncul lagi tiap jam bila
//     masih ada yang MENDESAK (kritis / naik ke Owner)
//   • di mode fokus tugas hanya bisa dilewati (pindah ke akhir) atau diberi hasil
//
// Isinya snapshot todo_daily (migrasi 0071) yang dibekukan DailyTaskBuilder /
// halaman Next To-do; di sini cukup dibaca + dikurangi yang sudah selesai/ditunda,
// jadi popup murah dan bisa tampil di halaman mana pun.
import { useState, useEffect, useMemo, useCallback } from 'react'
import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import Modal from './Modal'
import { Badge, Button } from './ui'
import { useAuth } from '../contexts/AuthContext'
import { getCurrentWorkspaceId } from '../utils/workspace'
import { loadMyDaily, loadTodoStates, actOnTodo, emitTodoChanged, TODO_EVENT } from '../data/nextTodo'
import { addActionLog } from '../data/gmvmaxActionLog'
import { APPROVAL_EVENT } from '../data/gmvmaxApprovals'
import { getProfile } from '../data/identity'
import { sisaTugas, popupDue, wibNow } from '../utils/nextTodoDaily'
import { HASIL, SEVERITY, rpRingkas, actionLogEntry } from '../utils/nextTodo'

const TAMPIL = 5
const CEK_MS = 5 * 60000
const read = (k) => { try { return localStorage.getItem(k) || '' } catch { return '' } }
const write = (k, v) => { try { localStorage.setItem(k, v) } catch { /* mode privat */ } }

export default function DailyTaskPopup({ onNavigate }) {
  const { user } = useAuth()
  const ws = getCurrentWorkspaceId()
  const seenKey = `todo_daily_seen_v1::${ws}::${user?.id}`
  const shownKey = `todo_daily_shown_v1::${ws}::${user?.id}`
  const [snap, setSnap] = useState(null)       // snapshot hari ini
  const [states, setStates] = useState([])
  const [open, setOpen] = useState(false)
  const [clock, setClock] = useState(() => Date.now())

  const uid = user?.id
  const muat = useCallback(async () => {
    if (!ws || !uid) return
    try {
      const tasks = await loadMyDaily(wibNow().date, uid)
      setSnap(tasks || [])
      setStates(tasks?.length ? await loadTodoStates(tasks.map(t => t.key)) : [])
    } catch { setSnap([]) }   // 0071 belum dijalankan → popup diam
  }, [ws, uid])
  useEffect(() => {
    const first = setTimeout(muat, 0)   // asinkron: jangan setState di badan efek
    window.addEventListener(TODO_EVENT, muat)
    const iv = setInterval(() => setClock(Date.now()), CEK_MS)
    return () => { clearTimeout(first); window.removeEventListener(TODO_EVENT, muat); clearInterval(iv) }
  }, [muat])

  const sisa = useMemo(() => sisaTugas(snap || [], states, clock), [snap, states, clock])
  useEffect(() => {
    if (open || !snap) return
    if (popupDue({ now: clock, tasks: sisa, seenDate: read(seenKey), lastShownAt: read(shownKey) })) {
      write(seenKey, wibNow(clock).date); write(shownKey, String(clock))
      setOpen(true)   // eslint-disable-line react-hooks/set-state-in-effect
    }
  }, [clock, sisa, snap, open, seenKey, shownKey])

  if (!open || !snap) return null
  return <Isi total={snap.length} sisa={sisa} user={user} onClose={() => { write(shownKey, String(Date.now())); setOpen(false) }}
    onNavigate={(page) => { setOpen(false); onNavigate?.(page) }} onDone={muat} />
}

function Isi({ total, sisa, user, onClose, onNavigate, onDone }) {
  const [fokus, setFokus] = useState(false)
  const [lewat, setLewat] = useState([])
  const [busy, setBusy] = useState(false)
  const [pesan, setPesan] = useState('')
  const [nama, setNama] = useState('')
  useEffect(() => { if (user?.id) getProfile(user.id).then(p => setNama(p?.name || '')).catch(() => {}) }, [user?.id])

  const antrean = useMemo(() => {
    const urut = (t) => lewat.lastIndexOf(t.key)
    return [...sisa].sort((a, b) => urut(a) - urut(b))
  }, [sisa, lewat])
  const t = antrean[0]
  const done = total - sisa.length
  const mendesak = antrean.filter(x => x.urgent).length

  async function hasil(outcome, label) {
    if (!t || busy) return
    setBusy(true); setPesan('')
    try {
      await actOnTodo(t, 'resolve', outcome, nama)
      const entry = actionLogEntry(t, outcome)
      if (entry) {
        // Log Optimasi mendengarkan APPROVAL_EVENT untuk memuat ulang jurnalnya.
        try { await addActionLog(entry); window.dispatchEvent(new CustomEvent(APPROVAL_EVENT)) } catch { /* to-do tetap selesai */ }
      }
      const sisaMendesak = antrean.slice(1).filter(x => x.urgent).length
      setPesan(t.urgent && sisaMendesak === 0 ? 'Semua yang mendesak selesai. Popup tidak menagih lagi hari ini.' : `Tercatat: ${label}.`)
      emitTodoChanged()
      onDone()
    } catch (e) {
      setPesan(e.message || 'Hasil belum tersimpan. Coba lagi.')
    } finally { setBusy(false) }
  }
  const lewati = () => {
    if (antrean.length < 2) { setPesan('Ini tugas terakhir.'); return }
    setLewat(l => [...l, t.key]); setPesan('Dilewati, masuk lagi di akhir antrean.')
  }

  const progres = (
    <div className="mt-3">
      <div className="h-1.5 rounded-full bg-fill/10 overflow-hidden">
        <div className="h-full bg-accent rounded-full" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
      <p className="text-[11px] text-ink-faint mt-1">{done} dari {total} selesai</p>
    </div>
  )

  return (
    <Modal title="Tugas hari ini" maxWidth="max-w-lg" onClose={onClose}
      subtitle={mendesak > 0 ? `${mendesak} mendesak — ditutup, diingatkan lagi 1 jam` : 'Potongan Next To-do untukmu hari ini'}>
      <div className="px-5 py-4">
        {!t ? (
          <>
            <CheckCircle2 className="w-8 h-8 text-green-500" aria-hidden="true" />
            <p className="text-base font-bold text-ink-strong mt-2">Semua tugas hari ini selesai</p>
            {progres}
            <Button variant="primary" className="mt-4" onClick={onClose}>Tutup</Button>
          </>
        ) : fokus ? (
          <>
            <button onClick={() => { setFokus(false); setPesan('') }} className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-ink">
              <ArrowLeft className="w-3.5 h-3.5" /> Daftar
            </button>
            {progres}
            <div className="mt-3 flex items-center gap-1.5 flex-wrap">
              <Badge size="xs" tone={SEVERITY[t.severity]?.tone}>{SEVERITY[t.severity]?.label}</Badge>
              {t.stake > 0 && <Badge size="xs" tone="muted">{rpRingkas(t.stake)}{t.stakeNote ? ` · ${t.stakeNote}` : ''}</Badge>}
            </div>
            <p className="text-sm font-bold text-ink-strong mt-1.5 [overflow-wrap:anywhere]">{t.title}</p>
            <p className="text-xs text-ink-muted mt-0.5">{t.reason}</p>
            {t.link && <Button size="sm" className="mt-3" onClick={() => onNavigate(t.link.page)}>1. {t.link.label}</Button>}
            <p className="text-xs font-semibold text-ink-muted mt-4">{t.link ? '2. ' : ''}Isi hasil untuk lanjut</p>
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2">
              {HASIL.map(h => <Button key={h.value} size="sm" disabled={busy} onClick={() => hasil(h.value, h.label)}>{h.label}</Button>)}
            </div>
            <Button size="sm" variant="ghost" className="mt-2" disabled={busy} onClick={lewati}>Lewati dulu</Button>
            <p role="status" className="text-xs text-ink-muted mt-2 min-h-4">{pesan}</p>
          </>
        ) : (
          <>
            <p className="text-sm text-ink-muted">
              {antrean.length} tugas · {rpRingkas(antrean.reduce((s, x) => s + (x.stake || 0), 0))} dipertaruhkan
            </p>
            {progres}
            <ul className="mt-3 space-y-2">
              {antrean.slice(0, TAMPIL).map(x => (
                <li key={x.key} className="rounded-xl border border-line/10 bg-fill/5 px-3 py-2">
                  <p className="text-sm font-semibold text-ink truncate">
                    {x.urgent && <span className="text-red-500">● </span>}{x.title}
                  </p>
                  <p className="text-xs text-ink-faint truncate">{x.stake > 0 ? `${rpRingkas(x.stake)} · ` : ''}{x.reason}</p>
                </li>
              ))}
            </ul>
            {antrean.length > TAMPIL && <p className="text-xs text-ink-faint mt-2">+{antrean.length - TAMPIL} lainnya</p>}
            <div className="mt-4 flex gap-2 flex-wrap">
              <Button variant="primary" onClick={() => setFokus(true)}>Kerjakan</Button>
              <Button onClick={() => onNavigate('next_todo')}>Buka Next To-do</Button>
            </div>
            <p role="status" className="text-xs text-ink-muted mt-2 min-h-4">{pesan}</p>
          </>
        )}
      </div>
    </Modal>
  )
}
