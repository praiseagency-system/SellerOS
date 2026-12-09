// Satu baris to-do: severity, alasan, nilai, tombol ke halamannya, Tunda/Selesai.
// Dipakai ketiga tab Next To-do.
import { useState } from 'react'
import {
  AlertTriangle, Flame, Rocket, KeyRound, ShieldAlert, Wallet, Inbox, DatabaseZap, ClipboardCheck, Bell,
  BadgePercent, Filter, TrendingDown, PackageX, Scale, Ban,
} from 'lucide-react'
import { Badge, Button, IconTile } from '../../components/ui'
import {
  putuskanTunda, teksEskalasi, rpRingkas, SEVERITY, HASIL, ALASAN_TUNDA, TUNDA_ESKALASI, TUNDA_HARI,
} from '../../utils/nextTodo'
import { setBoostStage } from '../../utils/boostStage'

const KIND_ICON = {
  stale: DatabaseZap, boros: Flame, boost: Rocket, izin: KeyRound, renew: KeyRound, 'spark-exp': ShieldAlert,
  idle: Wallet, pikat: Inbox, daftar: ClipboardCheck, keputusan: Bell, rugi: BadgePercent,
  q3: Filter, turun: TrendingDown, 'produk-rugi': PackageX, tipis: Scale, batal: Ban,
}

export default function TodoItem({ t, access, onAct, onNavigate }) {
  const [mode, setMode] = useState(null)   // 'hasil' | 'tunda' | null
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [info, setInfo] = useState('')
  const sev = SEVERITY[t.severity]
  const Icon = KIND_ICON[t.kind] || AlertTriangle
  const tunda = putuskanTunda(t.state, access.isOwner)
  const lock = !access.canWrite ? 'Peran viewer hanya bisa melihat.' : ''

  async function run(action, detail) {
    setBusy(true); setErr('')
    try {
      const r = await onAct(t, action, detail)
      // Baris hilang sendiri bila selesai/ditunda; yang naik tetap tampil.
      setMode(null)
      if (r.result === 'escalated') setInfo('Tunda ke-3 — to-do ini kini naik ke Owner.')
      if (r.warn) setInfo(r.warn)
    } catch (e) {
      setErr(e.message || 'Belum tersimpan. Coba lagi.')
    } finally { setBusy(false) }
  }

  return (
    <li className="px-5 py-3.5">
      <div className="flex gap-3 items-start">
        <IconTile icon={Icon} tone={sev.tone} size="sm" className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="text-sm font-semibold text-ink-strong [overflow-wrap:anywhere]">{t.title}</p>
            <Badge tone={sev.tone} size="xs">{sev.label}</Badge>
            {t.stake > 0 && (
              <Badge tone="muted" size="xs" title={`${Math.round(t.stake).toLocaleString('id-ID')} — dasar urutan`}>
                {rpRingkas(t.stake)}{t.stakeNote ? ` · ${t.stakeNote}` : ''}
              </Badge>
            )}
            {t.dueLabel && <Badge tone={t.severity === 'critical' ? 'red' : 'muted'} size="xs" outline>{t.dueLabel}</Badge>}
          </div>
          <p className="text-xs text-ink-muted mt-0.5">{t.reason}</p>
          {t.note && <p className="text-xs text-violet-500 mt-0.5">{t.note}</p>}
          {t.cekUlang && <p className="text-xs font-semibold text-amber-500 mt-0.5">{t.cekUlang}</p>}
          {t.escalated && <p className="text-xs font-semibold text-red-500 mt-0.5">{teksEskalasi(t.escalated)}</p>}
          {!t.escalated && t.snoozeCount > 0 && <p className="text-[11px] text-ink-faint mt-0.5">Sudah ditunda {t.snoozeCount}×</p>}
          {info && <p className="text-xs text-amber-500 mt-0.5">{info}</p>}
        </div>
        <div className="flex flex-col sm:flex-row gap-1.5 flex-shrink-0 items-end sm:items-start">
          {t.link && onNavigate && (
            <Button size="sm" onClick={() => { if (t.link.stage) setBoostStage(t.link.stage); onNavigate(t.link.page) }}>{t.link.label}</Button>
          )}
          <Button size="sm" variant="ghost" disabled={busy || !!lock || tunda === 'forbidden'}
            title={lock || (tunda === 'forbidden' ? 'Sudah naik ke Owner — hanya Owner yang boleh menunda.' : `Sembunyikan ${TUNDA_HARI} hari — pilih alasannya`)}
            onClick={() => setMode(m => (m === 'tunda' ? null : 'tunda'))}>Tunda</Button>
          <Button size="sm" variant="primary" disabled={busy || !!lock} title={lock || 'Tandai selesai — pilih hasilnya'}
            onClick={() => setMode(m => (m === 'hasil' ? null : 'hasil'))}>Selesai</Button>
        </div>
      </div>
      {mode && (
        <div className="mt-2 ml-10 rounded-lg border border-line/10 bg-fill/5 px-3 py-2">
          <p className="text-[11.5px] text-ink-muted">
            {mode === 'hasil' ? 'Hasilnya:'
              : tunda === 'escalate' ? `Alasan ditunda — ini tunda ke-${TUNDA_ESKALASI}: to-do TIDAK disembunyikan, tapi naik ke Owner.`
                : `Alasan ditunda ${TUNDA_HARI} hari (tunda ke-${TUNDA_ESKALASI} naik ke Owner):`}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {(mode === 'hasil' ? HASIL : ALASAN_TUNDA).map(o => (
              <Button key={o.value} size="sm" disabled={busy}
                onClick={() => run(mode === 'hasil' ? 'resolve' : 'snooze', o.value)}>{o.label}</Button>
            ))}
            <Button size="sm" variant="ghost" className="ml-auto" disabled={busy} onClick={() => { setMode(null); setErr('') }}>Batal</Button>
          </div>
          {err && <p className="text-xs text-red-500 mt-1.5">{err}</p>}
        </div>
      )}
      {!mode && err && <p className="text-xs text-red-500 mt-1 ml-10">{err}</p>}
    </li>
  )
}
