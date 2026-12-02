// Next To-do — satu daftar kerja per tab, tindakan paling penting di atas.
// Fase 1: Iklan (GMV Max) & Campaign. Meniru Next to-do Pikat:
//   • tiap to-do: severity, alasan, nilai yang dipertaruhkan, tombol ke halamannya
//   • Selesai wajib pilih hasil; Tunda wajib pilih alasan & menyembunyikan 7 hari
//   • tunda ke-3 naik ke Owner (dijaga RPC todo_act, migrasi 0070)
//   • to-do iklan yang selesai ikut dicatat di Log Optimasi
// Aturan to-do = utils/nextTodo.js (murni), bahannya dimuat di sini dengan
// loader yang sama dengan AI Insight & Campaign Pricing.
import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  AlertOctagon, AlertTriangle, TrendingUp, ArrowUpCircle, RefreshCw, Flame, Rocket, KeyRound,
  ShieldAlert, Wallet, Inbox, DatabaseZap, ClipboardCheck, Bell, BadgePercent,
} from 'lucide-react'
import { useGmvMax } from '../contexts/GmvMaxContext'
import { useAuth } from '../contexts/AuthContext'
import { SegmentedControl, SectionCard, Badge, Button, KpiCard, IconTile, SkeletonRows } from '../components/ui'
import { buildRecommendations } from '../utils/gmvmaxRecommendations'
import { loadCampaignSettingsHistory, latestPerCampaign } from '../data/gmvmaxCampaignSettings'
import { loadLatestSparkAuth } from '../data/gmvmaxSparkAuth'
import { loadCreativeExcludeState, APPROVAL_EVENT } from '../data/gmvmaxApprovals'
import { listCampaigns } from '../data/campaigns'
import { listProducts } from '../data/calcProducts'
import { getSeenAt } from '../utils/campaignActivity'
import { getCurrentWorkspaceId } from '../utils/workspace'
import { loadTodoStates, actOnTodo, loadMyAccess, loadPikatOpen } from '../data/nextTodo'
import {
  iklanTodos, campaignTodos, applyStates, sortTodos, countBySeverity, putuskanTunda, actionLogEntry,
  teksEskalasi, rpRingkas, SEVERITY, HASIL, ALASAN_TUNDA, TUNDA_ESKALASI, TUNDA_HARI,
} from '../utils/nextTodo'

const TABS = [
  { value: 'iklan', label: 'Iklan (GMV Max)' },
  { value: 'campaign', label: 'Campaign' },
]
const KIND_ICON = {
  stale: DatabaseZap, boros: Flame, boost: Rocket, izin: KeyRound, 'spark-exp': ShieldAlert,
  idle: Wallet, pikat: Inbox, daftar: ClipboardCheck, keputusan: Bell, rugi: BadgePercent,
}
const PAGE_SIZE = 25

export default function NextTodoPage({ onNavigate }) {
  const gmv = useGmvMax()
  const { user } = useAuth()
  const [tab, setTab] = useState('iklan')
  const [sevFilter, setSevFilter] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const [tick, setTick] = useState(0)   // tombol muat ulang

  // ── Bahan Iklan yang tak ada di context (sama dengan InsightPage) ─────────
  const [settings, setSettings] = useState(null)
  const [sparkAuth, setSparkAuth] = useState([])
  const [excludes, setExcludes] = useState(null)
  const [pikatOpen, setPikatOpen] = useState([])
  useEffect(() => {
    let alive = true
    loadCampaignSettingsHistory({ days: 30 })
      .then(rows => { if (alive) setSettings(latestPerCampaign(rows)) })
      .catch(() => { if (alive) setSettings([]) })
    loadLatestSparkAuth().then(r => { if (alive) setSparkAuth(r) }).catch(() => {})
    loadPikatOpen().then(r => { if (alive) setPikatOpen(r) }).catch(() => {})   // tabel 0064 belum ada → kosong
    return () => { alive = false }
  }, [tick])
  const muatExcludes = useCallback(() => { loadCreativeExcludeState().then(setExcludes).catch(() => {}) }, [])
  useEffect(() => {
    muatExcludes()
    window.addEventListener(APPROVAL_EVENT, muatExcludes)
    return () => window.removeEventListener(APPROVAL_EVENT, muatExcludes)
  }, [muatExcludes, tick])

  // ── Bahan Campaign ─────────────────────────────────────────────────────────
  const [campaigns, setCampaigns] = useState(null)
  const [products, setProducts] = useState([])
  const [campErr, setCampErr] = useState(false)
  useEffect(() => {
    let alive = true
    Promise.all([listCampaigns(), listProducts()])
      .then(([cs, ps]) => { if (alive) { setCampaigns(cs); setProducts(ps); setCampErr(false) } })
      .catch(() => { if (alive) { setCampaigns([]); setCampErr(true) } })
    return () => { alive = false }
  }, [tick])

  // ── Peran ─────────────────────────────────────────────────────────────────
  const [access, setAccess] = useState({ canWrite: false, isOwner: false })
  useEffect(() => { loadMyAccess().then(setAccess).catch(() => {}) }, [])

  // ── To-do mentah (murni) ──────────────────────────────────────────────────
  const iklanRaw = useMemo(() => {
    if (!gmv.hasData) return iklanTodos({ freshness: gmv.freshness, pikatOpen })
    const groups = buildRecommendations({ videos: gmv.videos, thresholds: gmv.thresholds, settings: settings || [], sparkAuth, excludes })
    return iklanTodos({ groups, freshness: gmv.freshness, pikatOpen, videos: gmv.videos })
  }, [gmv.hasData, gmv.videos, gmv.thresholds, gmv.freshness, settings, sparkAuth, excludes, pikatOpen])
  const iklanReady = !gmv.loading && !gmv.creativesLoading && settings !== null

  const campaignRaw = useMemo(() => {
    if (!campaigns) return []
    const productMap = Object.fromEntries(products.map(p => [p.id, p]))
    return campaignTodos({ campaigns, productMap, seenAt: getSeenAt(getCurrentWorkspaceId()), selfEmail: user?.email || '' })
  }, [campaigns, products, user?.email])

  // ── Keadaan tersimpan (todo_states) ───────────────────────────────────────
  const [states, setStates] = useState(new Map())
  const [stateErr, setStateErr] = useState('')
  const allKeys = useMemo(() => [...iklanRaw, ...campaignRaw].map(t => t.key).sort().join('\n'), [iklanRaw, campaignRaw])
  useEffect(() => {
    if (!allKeys) return
    let alive = true
    loadTodoStates(allKeys.split('\n'))
      .then(rows => { if (alive) { setStates(new Map(rows.map(r => [r.todo_key, r]))); setStateErr('') } })
      .catch(e => { if (alive) setStateErr(e.message || 'Gagal memuat keadaan to-do.') })
    return () => { alive = false }
  }, [allKeys, tick])

  const lists = useMemo(() => ({
    iklan: sortTodos(applyStates(iklanRaw, [...states.values()])),
    campaign: sortTodos(applyStates(campaignRaw, [...states.values()])),
  }), [iklanRaw, campaignRaw, states])

  const current = lists[tab]
  const counts = countBySeverity(current)
  const shown = sevFilter === 'escalated' ? current.filter(t => t.escalated)
    : sevFilter ? current.filter(t => t.severity === sevFilter) : current
  const ready = tab === 'iklan' ? iklanReady : campaigns !== null

  // ── Aksi ──────────────────────────────────────────────────────────────────
  const act = useCallback(async (todo, action, detail) => {
    const res = await actOnTodo(todo, action, detail)
    setStates(prev => new Map(prev).set(todo.key, res.state))
    let warn = ''
    if (action === 'resolve') {
      const entry = actionLogEntry(todo, detail)
      if (entry) {
        try { await gmv.logAction(entry) } catch { warn = 'To-do selesai, tapi belum tercatat di Log Optimasi.' }
      }
    }
    return { result: res.result, warn }
  }, [gmv])

  const pick = (v) => { setTab(v); setSevFilter(null); setShowAll(false) }
  const kpi = (key) => () => setSevFilter(f => (f === key ? null : key))

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <p className="text-sm text-ink-muted max-w-2xl">
          Tindakan paling penting di atas, urut dari tingkat bahaya lalu nilai yang dipertaruhkan.
          Selesai wajib pilih hasil; Tunda menyembunyikan {TUNDA_HARI} hari (tunda ke-{TUNDA_ESKALASI} naik ke Owner).
        </p>
        <Button size="sm" icon={RefreshCw} onClick={() => setTick(t => t + 1)}>Muat ulang</Button>
      </div>

      <SegmentedControl ariaLabel="Jenis to-do" value={tab} onChange={pick}
        options={TABS.map(t => ({ ...t, count: lists[t.value].length }))} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard icon={AlertOctagon} tone="red" label={SEVERITY.critical.label} value={counts.critical}
          sub={sevFilter === 'critical' ? 'difilter — klik lagi' : 'bocor / tertinggal sekarang'} onClick={kpi('critical')} />
        <KpiCard icon={AlertTriangle} tone="amber" label={SEVERITY.warning.label} value={counts.warning}
          sub={sevFilter === 'warning' ? 'difilter — klik lagi' : 'perlu ditindaklanjuti'} onClick={kpi('warning')} />
        <KpiCard icon={TrendingUp} tone="green" label={SEVERITY.growth.label} value={counts.growth}
          sub={sevFilter === 'growth' ? 'difilter — klik lagi' : 'uang yang belum diambil'} onClick={kpi('growth')} />
        <KpiCard icon={ArrowUpCircle} tone="violet" label="Naik ke Owner" value={counts.escalated}
          sub={sevFilter === 'escalated' ? 'difilter — klik lagi' : `ditunda ${TUNDA_ESKALASI}×`} onClick={kpi('escalated')} />
      </div>

      {stateErr && (
        <p className="text-xs tone-amber rounded-lg px-3 py-2">Keadaan tunda/selesai belum termuat: {stateErr}</p>
      )}
      {tab === 'campaign' && campErr && (
        <p className="text-xs tone-red rounded-lg px-3 py-2">Gagal memuat campaign. Coba muat ulang.</p>
      )}

      <SectionCard flush
        title={tab === 'iklan' ? 'To-do iklan GMV Max' : 'To-do campaign'}
        subtitle={tab === 'iklan'
          ? `Dari Aksi Hari Ini AI Insight${gmv.periodName ? ` · ${gmv.periodName}` : ''}${gmv.freshness ? ` · data s/d ${gmv.freshness.label}` : ''}`
          : 'Dari Campaign Pricing: pendaftaran tertinggal, keputusan client baru, harga yang rugi'}
        right={sevFilter && <Button size="sm" variant="ghost" onClick={() => setSevFilter(null)}>Hapus filter</Button>}>
        {!ready ? (
          <div className="px-5 pb-5"><SkeletonRows rows={5} /></div>
        ) : shown.length === 0 ? (
          <p className="px-5 pb-6 pt-2 text-sm text-ink-faint">
            {tab === 'iklan' && !gmv.hasData ? 'Belum ada data GMV Max — import dulu di Import Data.'
              : sevFilter ? 'Tidak ada to-do di kelompok ini.' : 'Tidak ada to-do. Semua beres untuk saat ini.'}
          </p>
        ) : (
          <ul className="divide-y divide-line/10 border-t border-line/10">
            {(showAll ? shown : shown.slice(0, PAGE_SIZE)).map(t => (
              <TodoItem key={t.key} t={t} access={access} onAct={act} onNavigate={onNavigate} />
            ))}
          </ul>
        )}
        {ready && !showAll && shown.length > PAGE_SIZE && (
          <div className="px-5 py-3 border-t border-line/10">
            <Button size="sm" variant="ghost" onClick={() => setShowAll(true)}>Tampilkan semua ({shown.length})</Button>
          </div>
        )}
      </SectionCard>
    </div>
  )
}

function TodoItem({ t, access, onAct, onNavigate }) {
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
          {t.escalated && <p className="text-xs font-semibold text-red-500 mt-0.5">{teksEskalasi(t.escalated)}</p>}
          {!t.escalated && t.snoozeCount > 0 && <p className="text-[11px] text-ink-faint mt-0.5">Sudah ditunda {t.snoozeCount}×</p>}
          {info && <p className="text-xs text-amber-500 mt-0.5">{info}</p>}
        </div>
        <div className="flex flex-col sm:flex-row gap-1.5 flex-shrink-0 items-end sm:items-start">
          {t.link && onNavigate && (
            <Button size="sm" onClick={() => onNavigate(t.link.page)}>{t.link.label}</Button>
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
