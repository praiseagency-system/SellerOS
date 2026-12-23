// Boost Center — SATU alur bertahap (3 Des 2026, menggantikan 4 tab):
//   1 Kandidat       video jempolan (ROAS ≥ ambang bagus, ada order) belum berkode
//   2 Kode diminta   "Minta kode" → pipeline (gmvmax_boost) + ditagih lewat Pikat
//   3 Kode masuk     kode dari Pikat: belum diperiksa / bermasalah (+ tempel manual)
//   4 Siap diajukan  lolos pemeriksaan → ajukan ke 🔔
//   5 Di lonceng     menunggu persetujuan
//   6 Terikat        video ter-otorisasi di ad account (+ hasil sejak di-boost)
// Pemeriksaan kode berjalan di server tiap pagi (scripts/pikat-spark-check.mjs);
// halaman hanya memeriksa sedikit kode terbaru saat dibuka.
// 20 Des 2026: baris "Kode diminta" yang sudah berkode bisa langsung diajukan ke 🔔
// (tak perlu salin-tempel kode), dan satu kotak cari menyaring semua tahap.
import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { Rocket, Copy, Check, Trash2, Zap, Plus, Search, X, CalendarClock, Send, Loader2, BellRing, ChevronDown } from 'lucide-react'
import { useGmvMax } from '../../contexts/GmvMaxContext'
import { EmptyState, Pill, RoasBadge, VideoLabel, fmtRp, fmtRpC, fmtRoasX, DeltaBadge } from '../../components/gmvmax/ui'
import { loadVideosDaily } from '../../data/gmvmaxImports'
import { boostStatus, boostWindow, computeBoostPerf } from '../../utils/boostPerf'
import SparkBindingSection from '../../components/gmvmax/SparkBindingSection'
import VideoThumb from '../../components/gmvmax/VideoThumb'
import { harvestPikat, PIKAT_HARVEST_EVENT, ajukanKodeVideo, loadPendingSparkBinds, loadApprovalStatuses } from '../../data/pikatSpark'
import { APPROVAL_EVENT } from '../../data/gmvmaxApprovals'
import { siapkanCari, cocokCari } from '../../utils/boostSearch'
import { loadLatestSparkAuth } from '../../data/gmvmaxSparkAuth'
import { buildRecommendations, RENEW_DAYS } from '../../utils/gmvmaxRecommendations'
// Tahap diingat per perangkat; Next To-do menitipkan tahap tujuan lewat kunci yang sama.
import { BOOST_STAGE_KEY, BOOST_STAGES } from '../../utils/boostStage'

const STATUS = [
  { id: 'diminta', label: 'Diminta ke kreator', tone: 'amber' },
  { id: 'ada_kode', label: 'Kode tersedia', tone: 'blue' },
  { id: 'terpasang', label: 'Terpasang (Ads)', tone: 'green' },
  { id: 'skip', label: 'Dilewati', tone: 'muted' },
]
const STATUS_TONE = {
  amber: 'bg-amber-500/15 text-amber-500', blue: 'bg-blue-500/15 text-blue-500',
  green: 'bg-emerald-500/15 text-emerald-500', muted: 'bg-fill/10 text-ink-faint',
}
// Nasib video di Pikat setelah "Minta kode" (kolom pikat_status, migrasi 0067).
const PIKAT_STATUS = {
  ditagih: { label: 'Ditagih lewat Pikat', tone: 'bg-blue-500/15 text-blue-300', sub: (b) => b.pikat_kreator ? `DM ke @${b.pikat_kreator} lewat Reminder Spark` : 'masuk Diminta tim Ads' },
  ditagih_ulang: { label: 'Kode ditolak · ditagih ulang', tone: 'bg-amber-500/15 text-amber-400', sub: (b) => b.pikat_kreator ? `@${b.pikat_kreator} diminta kode baru` : '' },
  berkode: { label: 'Sudah berkode di Pikat', tone: 'bg-emerald-500/15 text-emerald-400', sub: () => 'kode sudah terisi — tinggal klik Ajukan' },
  terikat: { label: 'Sudah terikat', tone: 'bg-emerald-500/15 text-emerald-400', sub: () => '' },
  bukan_pikat: { label: 'Bukan kreator Pikat · minta manual', tone: 'bg-red-500/15 text-red-300', sub: () => 'video tak disetor di Pikat — Pikat tak bisa menagihnya' },
  lain: { label: 'Tercatat di Pikat', tone: 'bg-fill/10 text-ink-muted', sub: () => '' },
}

const statusMeta = id => STATUS.find(s => s.id === id) || STATUS[0]

const fmtD = (iso) => {
  if (!iso) return '—'
  const d = new Date(`${iso}T00:00:00`)
  return isNaN(d) ? iso : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

// Badge status boost berjangka (Berlangsung/Selesai) dari tanggal.
function BoostStatusBadge({ b }) {
  const st = boostStatus(b)
  if (!st) return null
  if (st === 'live') return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-500/15 text-emerald-400">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" style={{ boxShadow: '0 0 0 3px rgba(52,211,153,0.2)' }} />
      Berlangsung
    </span>
  )
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold bg-fill/10 text-ink-faint">
      <span className="w-1.5 h-1.5 rounded-full bg-ink-faint" /> Selesai
    </span>
  )
}

// Panel performa "sejak di-boost" + delta vs periode sebelum (panjang sama).
function BoostPerfPanel({ b, daily }) {
  const perf = computeBoostPerf(daily, b)
  if (!perf) return null
  const { window: w, since, before } = perf
  const hasBefore = before.cost > 0 || before.revenue > 0
  return (
    <div className="mt-2.5 rounded-xl border p-3 bg-accent/[0.06] border-accent/20">
      <p className="text-[9px] font-semibold uppercase tracking-widest text-blue-400 mb-2">
        Performa sejak di-boost · {fmtD(w.start)} {w.ongoing ? '→ kini' : `– ${fmtD(w.end)}`} · {w.lengthDays} hari
        {hasBefore && <span className="text-ink-faint"> · vs {w.lengthDays} hari sebelumnya</span>}
      </p>
      <div className="flex items-stretch divide-x divide-line/10">
        <PerfCell label="Cost" value={fmtRpC(since.cost)} />
        <PerfCell label="Revenue" value={fmtRpC(since.revenue)} tone="text-emerald-500"
          delta={hasBefore && <DeltaBadge cur={since.revenue} prev={before.revenue} fmt={fmtRpC} />} />
        <PerfCell label="Orders" value={since.orders.toLocaleString('id-ID')}
          delta={hasBefore && <DeltaBadge cur={since.orders} prev={before.orders} />} />
        <PerfCell label="ROAS" value={fmtRoasX(since.roas)}
          delta={hasBefore && before.roas != null && since.roas != null &&
            <DeltaBadge cur={since.roas} prev={before.roas} fmt={(v) => v.toFixed(1) + 'x'} percent={false} />} />
      </div>
    </div>
  )
}
function PerfCell({ label, value, delta, tone = 'text-ink-strong' }) {
  return (
    <div className="flex-1 min-w-0 px-3 first:pl-0">
      <p className="text-[9px] uppercase tracking-wide text-ink-faint mb-0.5">{label}</p>
      <p className={`text-[13px] font-semibold tabular-nums whitespace-nowrap ${tone}`}>{value}</p>
      {delta && <div className="mt-0.5">{delta}</div>}
    </div>
  )
}

// Strip alur: satu kotak per tahap (angka + arti), klik = buka tahap itu.
// Angka null = belum termuat ("…"), bukan 0.
function StageStrip({ stage, onPick, counts, loading, sub, warn = {}, cari = false }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
      {BOOST_STAGES.map((st, i) => {
        const active = st.id === stage
        const n = counts[st.id]
        const isLoading = (st.id === 'terikat' && loading.terikat) || (['masuk', 'siap', 'lonceng'].includes(st.id) && loading.inbox)
        const hot = cari ? n > 0 : st.hot && n > 0
        return (
          <button key={st.id} type="button" onClick={() => onPick(st.id)} aria-pressed={active}
            className={`relative text-left rounded-xl border px-3 py-2.5 transition-colors ${active
              ? 'border-accent bg-accent/10'
              : 'border-line/10 bg-surface hover:bg-fill/5'}`}>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">{i + 1} · {st.label}</p>
            <p className={`text-xl font-bold tabular-nums leading-tight ${hot ? 'text-amber-400' : 'text-ink-strong'}`}>{isLoading ? '…' : n == null ? '—' : n.toLocaleString('id-ID')}</p>
            <p className={`text-[10.5px] leading-snug truncate ${warn[st.id] ? 'text-red-400 font-semibold' : 'text-ink-faint'}`}>{cari ? (n > 0 ? 'cocok pencarian' : 'tak ada yang cocok') : (sub[st.id] || st.hint)}</p>
            {i < BOOST_STAGES.length - 1 && <span className="hidden xl:block absolute -right-[7px] top-1/2 -translate-y-1/2 text-ink-faint text-xs z-10" aria-hidden="true">›</span>}
          </button>
        )
      })}
    </div>
  )
}

export default function BoostPage() {
  const { videos, thresholds, boost, hasData, requestBoost, updateBoost, removeBoost, reloadBoost } = useGmvMax()
  const [filter, setFilter] = useState('all')
  const [showAdd, setShowAdd] = useState(false)
  // "Minta kode" = satu-satunya sumber "Diminta tim Ads" di Pikat (keputusan user
  // 30 Sep 2026) — langsung dikirim, tak menunggu tarikan berikutnya. Workspace yang
  // belum tersambung ke Pikat: panggilan ditolak diam-diam, pipeline tetap jalan.
  // Dulu galatnya ditelan (tombol tampak "tak berfungsi" — laporan user 30 Sep 2026):
  // kini tombol menunjukkan proses & pesan galat asli dari database per video.
  const [meminta, setMeminta] = useState(null)       // video_id yang sedang diproses
  const [galatMinta, setGalatMinta] = useState({})   // video_id → pesan galat
  async function mintaKode(v) {
    setMeminta(v.videoId)
    setGalatMinta(g => { const n = { ...g }; delete n[v.videoId]; return n })
    try {
      await requestBoost(v)
      harvestPikat().catch(() => {})
    } catch (e) {
      const pesan = [e?.message, e?.details, e?.hint, e?.code && `kode ${e.code}`].filter(Boolean).join(' · ')
      setGalatMinta(g => ({ ...g, [v.videoId]: pesan || 'Gagal menyimpan ke pipeline.' }))
    } finally { setMeminta(null) }
  }

  useEffect(() => {
    const onHarvest = () => { reloadBoost?.() }
    window.addEventListener(PIKAT_HARVEST_EVENT, onHarvest)
    return () => window.removeEventListener(PIKAT_HARVEST_EVENT, onHarvest)
  }, [reloadBoost])

  // ── Cari (video ID / kreator / judul / kode) — menyaring SEMUA tahap ──────
  const [cari, setCari] = useState('')
  const kata = useMemo(() => siapkanCari(cari), [cari])

  // ── Ajukan langsung dari pipeline ─────────────────────────────────────────
  // lonceng: video_id → approval_id ikatan yang menunggu di 🔔. Ikatan yang keluar
  // dari 🔔 dalam keadaan EXECUTED → baris pipeline dinaikkan ke "Terpasang".
  const [lonceng, setLonceng] = useState(() => new Map())
  const loncengRef = useRef(new Map())
  const updateBoostRef = useRef(updateBoost)
  useEffect(() => { updateBoostRef.current = updateBoost })
  const boostRef = useRef(boost)
  useEffect(() => { boostRef.current = boost }, [boost])
  useEffect(() => {
    let alive = true, t = null
    const muat = async () => {
      try {
        const baru = await loadPendingSparkBinds()
        if (!alive) return
        const keluar = [...loncengRef.current].filter(([vid]) => !baru.has(vid))
        loncengRef.current = baru; setLonceng(baru)
        if (!keluar.length) return
        const st = await loadApprovalStatuses(keluar.map(([, id]) => id))
        for (const [vid, id] of keluar) {
          const b = boostRef.current[vid]
          if (st.get(id) === 'EXECUTED' && b && ['diminta', 'ada_kode'].includes(b.status)) {
            await updateBoostRef.current(vid, { status: 'terpasang' }).catch(() => {})
          }
        }
      } catch { /* badge lonceng saja — gagal muat diabaikan */ }
    }
    muat()
    // Eksekusi ikatan berjalan setelah "Setujui" — beri jeda sebelum membaca ulang.
    const onChange = () => { clearTimeout(t); t = setTimeout(muat, 2500) }
    window.addEventListener(APPROVAL_EVENT, onChange)
    return () => { alive = false; clearTimeout(t); window.removeEventListener(APPROVAL_EVENT, onChange) }
  }, [])

  const [mengajukan, setMengajukan] = useState(null)   // video_id yang sedang diajukan
  const [hasilAjukan, setHasilAjukan] = useState({})   // video_id → { ok, msg }
  async function ajukan(b, code) {
    const vid = String(b.video_id)
    setMengajukan(vid)
    setHasilAjukan(h => { const n = { ...h }; delete n[vid]; return n })
    try {
      const r = await ajukanKodeVideo({
        videoId: vid, code, title: b.video_title, account: b.tiktok_account,
        source: b.pikat_status === 'berkode' ? 'PIKAT' : 'MANUAL',
      })
      const m = new Map(loncengRef.current).set(vid, r.approvalId)
      loncengRef.current = m; setLonceng(m)
      setHasilAjukan(h => ({ ...h, [vid]: { ok: true, msg: r.already ? 'Sudah menunggu di lonceng.' : 'Diajukan — setujui di 🔔 untuk mengikat ke ad account.' } }))
      return true
    } catch (e) {
      setHasilAjukan(h => ({ ...h, [vid]: { ok: false, msg: e.message || String(e) } }))
      return false
    } finally { setMengajukan(null) }
  }

  // Ajukan semua yang sudah berkode (mengikuti pencarian). Pratinjau TikTok
  // dibatasi 60/menit → jeda 1,2 dtk antar kode.
  const [massal, setMassal] = useState(null)   // { done, total } selama berjalan
  const [catatanMassal, setCatatanMassal] = useState(null)
  const berkode = Object.values(boost).filter(b => ['diminta', 'ada_kode'].includes(b.status)
    && String(b.boost_code || '').trim() && !lonceng.has(String(b.video_id))
    && cocokCari(kata, b.video_id, b.video_title, b.tiktok_account, b.boost_code, b.note, b.pikat_kreator))
  async function ajukanSemua() {
    const antre = [...berkode]
    setCatatanMassal(null); setMassal({ done: 0, total: antre.length })
    let ok = 0, gagal = 0
    for (const [i, b] of antre.entries()) {
      if (i) await new Promise(r => setTimeout(r, 1200))
      if (await ajukan(b, b.boost_code)) ok++; else gagal++
      setMassal({ done: i + 1, total: antre.length })
    }
    setMassal(null)
    setCatatanMassal(`${ok} video diajukan ke lonceng${gagal ? ` · ${gagal} gagal — lihat pesan merah di barisnya` : ''}.`)
  }

  // Tahap terakhir diingat per perangkat — kenyamanan saja, gagal baca/tulis diabaikan.
  const [stage, setStage] = useState(() => {
    try { const v = localStorage.getItem(BOOST_STAGE_KEY); return BOOST_STAGES.some(x => x.id === v) ? v : 'kandidat' } catch { return 'kandidat' }
  })
  const pilihTahap = (t) => { setStage(t); try { localStorage.setItem(BOOST_STAGE_KEY, t) } catch { /* abaikan */ } }
  const [inbox, setInbox] = useState(null)         // jumlah per tahap dari kotak Pikat (null = memuat)
  const [terikat, setTerikat] = useState(undefined) // video ter-otorisasi (undefined = memuat, null = gagal)
  const onInboxCounts = useCallback((c) => setInbox(c), [])
  const onTerikat = useCallback((n) => setTerikat(n), [])

  // Video jempolan yang otorisasinya habis ≤7 hari (potret harian worker) —
  // aturan SAMA dengan kartu AI Insight & to-do Next To-do (buildRecommendations).
  const [sparkAuth, setSparkAuth] = useState([])
  useEffect(() => {
    let alive = true
    loadLatestSparkAuth().then(r => { if (alive) setSparkAuth(r || []) }).catch(() => {})
    return () => { alive = false }
  }, [])
  const expiring = useMemo(
    () => buildRecommendations({ videos, thresholds, sparkAuth }).find(g => g.key === 'AUTH_EXPIRING_WINNER')?.items || [],
    [videos, thresholds, sparkAuth])
  const belumDiminta = expiring.filter(x => boost[x.id]?.status !== 'diminta')
  const [renewing, setRenewing] = useState(false)
  const [renewNote, setRenewNote] = useState(null)
  async function mintaPerpanjangan() {
    setRenewing(true); setRenewNote(null)
    let ok = 0, gagal = 0
    for (const x of belumDiminta) {
      try {
        await requestBoost(x.video, { note: `perpanjang otorisasi (habis ${String(x.rawEnd).slice(0, 10)})`, body: `Minta perpanjangan otorisasi spark (habis ${x.daysLeft} hari lagi)` })
        ok++
      } catch { gagal++ }
    }
    // Pikat menagih kreator (DM reminder) — pesan berbunyi "perpanjang", lihat planRequests.
    const h = await harvestPikat().catch(() => null)
    setRenewNote(`${ok} video dimintakan perpanjangan${h?.diminta != null ? ` · ${h.diminta} ditagih ke kreator lewat Pikat` : ''}${h?.bukanPikat ? ` · ${h.bukanPikat} bukan kreator Pikat (minta manual)` : ''}${gagal ? ` · ${gagal} gagal` : ''}.`)
    setRenewing(false)
  }

  // Metrik harian per video yang punya tanggal boost → hitung performa sejak
  // boost. Di-load sekali; refresh saat daftar video-berjangka berubah.
  const [daily, setDaily] = useState(new Map())
  const datedIds = useMemo(
    () => Object.values(boost).filter(b => b.boost_start).map(b => b.video_id).sort().join(','),
    [boost])
  useEffect(() => {
    const ids = datedIds ? datedIds.split(',') : []
    let active = true
    // loadVideosDaily([]) balik Map kosong — tak perlu setState sinkron.
    loadVideosDaily(ids).then(m => { if (active) setDaily(m) }).catch(() => {})
    return () => { active = false }
  }, [datedIds])

  // Rekomendasi: pemenang terbukti (ROAS ≥ ambang bagus, ada revenue & order) yang
  // BELUM masuk pipeline. Kandidat spend-kecil ditandai "organik" (prioritas).
  const recs = useMemo(() => {
    return videos
      .filter(v => v.videoId && !boost[v.videoId]
        && (v.lifetime.roas ?? 0) >= thresholds.roasGood
        && v.lifetime.revenue > 0 && (v.lifetime.orders || 0) >= 1)
      .map(v => ({ ...v, organic: v.lifetime.cost < thresholds.spendFloor }))
      .sort((a, b) => b.lifetime.revenue - a.lifetime.revenue)
      .filter(v => cocokCari(kata, v.videoId, v.title, v.account))
      .slice(0, kata ? 200 : 30)
  }, [videos, boost, thresholds, kata])

  // Pipeline lama dipecah ke tahapnya: diminta/ada_kode/skip → Kode diminta,
  // terpasang → Terikat (bersama panel hasil sejak di-boost).
  const boostCari = useMemo(() => Object.values(boost).filter(b =>
    cocokCari(kata, b.video_id, b.video_title, b.tiktok_account, b.boost_code, b.note, b.pikat_kreator)), [boost, kata])
  const pipeline = useMemo(() => {
    let list = boostCari.filter(b => (stage === 'terikat' ? b.status === 'terpasang' : b.status !== 'terpasang'))
    if (stage !== 'terikat' && filter !== 'all') list = list.filter(b => b.status === filter)
    return list.sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))
  }, [boostCari, filter, stage])

  const counts = STATUS.reduce((acc, s) => {
    acc[s.id] = boostCari.filter(b => b.status === s.id).length
    return acc
  }, { all: boostCari.length })
  const expiringCari = expiring.filter(x => cocokCari(kata, x.id, x.judul, x.akun))

  if (!hasData) return <EmptyState title="Belum ada data"
    desc="Upload dulu di Input Data untuk melihat rekomendasi video yang layak di-boost." />

  return (
    <div className="px-4 sm:px-6 py-5 sm:py-6 space-y-6">
      <div className="flex items-center gap-3 flex-wrap -mb-2">
        <div className="relative flex-1 min-w-[260px] max-w-xl">
          <Search className="w-4 h-4 text-ink-faint absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={cari} onChange={e => setCari(e.target.value)} type="search" aria-label="Cari video"
            onKeyDown={e => { if (e.key === 'Escape') setCari('') }}
            placeholder="Cari video ID, kreator, judul, atau kode… (bisa tempel link TikTok)"
            className="w-full pl-9 pr-9 py-2 rounded-xl bg-surface border border-line/15 text-ink text-sm placeholder:text-ink-faint focus:outline-none focus:border-accent/50" />
          {cari && (
            <button onClick={() => setCari('')} aria-label="Hapus pencarian"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink"><X className="w-4 h-4" /></button>
          )}
        </div>
        {kata && <p className="text-[11.5px] text-ink-faint">Angka di tiap tahap = video yang cocok · klik tahapnya untuk melihat</p>}
      </div>
      <StageStrip stage={stage} onPick={pilihTahap} cari={!!kata} counts={{
        kandidat: recs.length,
        diminta: (counts.diminta || 0) + (counts.ada_kode || 0) + (kata ? (counts.skip || 0) : 0),
        masuk: inbox?.connected === false ? null : inbox?.masuk,
        siap: inbox?.connected === false ? null : inbox?.siap,
        lonceng: inbox?.connected === false ? null : inbox?.lonceng,
        terikat,
      }} warn={{ terikat: !kata && expiring.length > 0 }} loading={{ inbox: inbox == null, terikat: terikat === undefined }} sub={{
        masuk: inbox?.connected === false ? 'Pikat belum tersambung' : inbox ? `${inbox.baru} belum diperiksa · ${inbox.cek} bermasalah` : null,
        terikat: expiring.length ? `${expiring.length} jempolan habis ≤${RENEW_DAYS} hari` : terikat === null ? 'gagal memuat daftar TikTok' : counts.terpasang ? `${counts.terpasang} dari pipeline` : null,
      }} />

      <SparkBindingSection stage={stage} onInboxCounts={onInboxCounts} onTerikat={onTerikat} kata={kata}>

      {/* ── Terikat: video jempolan yang izinnya segera habis ───────── */}
      {stage === 'terikat' && expiringCari.length > 0 && (
        <section className="mb-4 rounded-2xl border border-red-500/30 bg-red-500/5 p-4">
          <div className="flex items-start justify-between gap-3 flex-wrap mb-2">
            <div>
              <h3 className="text-sm font-bold text-ink-strong">Video jempolan · otorisasi habis ≤{RENEW_DAYS} hari · {expiring.length}</h3>
              <p className="text-[11.5px] text-ink-faint">Tanpa perpanjangan video ini keluar dari iklan. Tombol di kanan menagih kreatornya lewat Pikat (DM reminder) dan mencatatnya di Log Optimasi.</p>
            </div>
            <button onClick={mintaPerpanjangan} disabled={renewing || belumDiminta.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-white text-sm font-medium disabled:opacity-50">
              <CalendarClock className="w-4 h-4" /> {renewing ? 'Memproses…' : belumDiminta.length ? `Minta perpanjangan (${belumDiminta.length})` : 'Semua sudah diminta'}
            </button>
          </div>
          {renewNote && <p className="text-[11.5px] text-emerald-400 mb-2">{renewNote}</p>}
          <div className="space-y-1.5">
            {expiringCari.map(x => (
              <div key={x.id} className="flex items-center gap-3 bg-surface rounded-xl border border-line/10 px-3 py-2">
                <VideoThumb videoId={x.id} productId={x.video?.productId} account={x.akun} title={x.judul} size="table" />
                <div className="flex-1 min-w-0"><VideoLabel title={x.judul} account={x.akun} videoId={x.id} compact linkVideo /></div>
                <span className={`text-xs font-semibold tabular-nums ${x.daysLeft <= 2 ? 'text-red-400' : 'text-amber-400'}`}>{x.daysLeft === 0 ? 'habis hari ini' : `${x.daysLeft} hari lagi`}</span>
                <span className="text-xs text-ink-faint tabular-nums whitespace-nowrap">{fmtRp(x.video.lifetime.revenue)} · {fmtRoasX(x.video.lifetime.roas)}</span>
                {boost[x.id]?.status === 'diminta' && <span className="text-[11px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300">sudah diminta</span>}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── Rekomendasi ─────────────────────────────────────────── */}
      {stage === 'kandidat' && (
      <section>
        <div className="flex items-center gap-2 mb-3">
          <span className="w-7 h-7 rounded-lg bg-violet-500/15 text-violet-500 flex items-center justify-center"><Zap className="w-4 h-4" /></span>
          <h3 className="text-sm font-bold text-ink-strong">Rekomendasi minta kode boost</h3>
          <span className="text-xs text-ink-faint">{recs.length} video jempolan{kata ? ' cocok pencarian' : ''}</span>
        </div>
        {recs.length === 0 ? (
          <p className="text-sm text-ink-faint bg-surface rounded-2xl border border-line/10 p-4">
            {kata ? 'Tak ada kandidat yang cocok dengan pencarian.' : <>Tak ada video baru yang memenuhi syarat (ROAS ≥ {thresholds.roasGood}x, ada order) di luar pipeline. 🎉</>}
          </p>
        ) : (
          <div className="space-y-2">
            {recs.map(v => (
              <div key={v.videoId} className="bg-surface rounded-2xl border border-line/10 p-3.5 shadow-sm flex items-center gap-3">
                <VideoThumb videoId={v.videoId} productId={v.productId} account={v.account} title={v.title} />
                <div className="flex-1 min-w-0">
                  <VideoLabel title={v.title} account={v.account} videoId={v.videoId} compact linkVideo />
                  <div className="flex items-center gap-2 mt-1">
                    <RoasBadge roas={v.lifetime.roas} thresholds={thresholds} showLabel={false} />
                    <span className="text-xs text-ink-faint">{fmtRp(v.lifetime.revenue)} · {v.lifetime.orders || 0} order</span>
                    {v.organic && <span className="text-xs px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-500 font-medium">organik · spend kecil</span>}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 flex-shrink-0 max-w-[340px]">
                  <button onClick={() => mintaKode(v)} disabled={meminta === v.videoId}
                    title="Masuk pipeline & dikirim ke Spark Center Pikat (Diminta tim Ads)"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-white text-sm font-medium disabled:opacity-60">
                    <Rocket className="w-4 h-4" /> {meminta === v.videoId ? 'Memproses…' : 'Minta kode'}
                  </button>
                  {galatMinta[v.videoId] && (
                    <p className="text-[11px] text-red-400 text-right leading-snug">Gagal: {galatMinta[v.videoId]}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {/* ── Pipeline ────────────────────────────────────────────── */}
      {(stage === 'diminta' || (stage === 'terikat' && pipeline.length > 0)) && (
      <section className={stage === 'terikat' ? 'mt-4' : ''}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-ink-strong">{stage === 'terikat' ? 'Hasil sejak di-boost (dari pipeline)' : 'Kode diminta ke kreator'}</h3>
          <div className="flex items-center gap-2">
          {stage !== 'terikat' && (berkode.length > 0 || massal) && (
            <button onClick={ajukanSemua} disabled={!!massal || mengajukan != null}
              title="Kode tiap video dipratinjau (read-only) lalu masuk lonceng — setujui di 🔔 untuk mengikat"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60">
              {massal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {massal ? `Mengajukan ${massal.done}/${massal.total}…` : `Ajukan semua yang berkode (${berkode.length})`}
            </button>
          )}
          <button onClick={() => setShowAdd(s => !s)}
            hidden={stage === 'terikat'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
              showAdd ? 'border-line/15 text-ink-muted' : 'border-accent/40 text-accent hover:bg-accent/10'
            }`}>
            {showAdd ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {showAdd ? 'Tutup' : 'Tambah kode'}
          </button>
          </div>
        </div>
        {catatanMassal && stage !== 'terikat' && <p className="text-[11.5px] text-emerald-400 -mt-1 mb-3">{catatanMassal}</p>}
        {showAdd && (
          <AddManualPanel videos={videos} boost={boost}
            onAdd={async (v, code) => {
              await requestBoost(v)
              if (code) await updateBoost(v.videoId, { boostCode: code, status: 'ada_kode' })
              setShowAdd(false)
            }} />
        )}
        {pipeline.length === 0 && filter === 'all' ? (
          <p className="text-sm text-ink-faint bg-surface rounded-2xl border border-line/10 p-4">
            {kata ? 'Tak ada video di tahap ini yang cocok dengan pencarian.' : <>Belum ada video yang dimintai kode. Klik "Minta kode" di tahap Kandidat, atau "Tambah kode" untuk memasukkan video mana pun.</>}
          </p>
        ) : (
          <>
            {stage !== 'terikat' && <div className="flex flex-wrap gap-1.5 mb-3">
              <Pill active={filter === 'all'} tone="blue" count={counts.all - (counts.terpasang || 0)} onClick={() => setFilter('all')}>Semua</Pill>
              {STATUS.filter(st => st.id !== 'terpasang').map(s => (
                <Pill key={s.id} active={filter === s.id} tone={s.tone} count={counts[s.id]} onClick={() => setFilter(s.id)}>{s.label}</Pill>
              ))}
            </div>}
            <div className="space-y-2">
              {pipeline.map(b => (
                <BoostRow key={b.video_id} b={b} thresholds={thresholds}
                  daily={daily.get(b.video_id)}
                  onUpdate={updateBoost} onRemove={removeBoost}
                  diLonceng={lonceng.has(String(b.video_id))} onAjukan={ajukan}
                  mengajukan={mengajukan === String(b.video_id)} sibuk={!!massal} hasil={hasilAjukan[String(b.video_id)]} />
              ))}
            </div>
          </>
        )}
      </section>
      )}
      </SparkBindingSection>
    </div>
  )
}

// Panel "Tambah kode" manual: cari video mana pun (judul/akun/video ID) yang
// belum di pipeline, opsional langsung tempel kodenya → status ada_kode.
function AddManualPanel({ videos, boost, onAdd }) {
  const [q, setQ] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const cands = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return []
    return videos
      .filter(v => v.videoId && !boost[v.videoId] && (
        (v.title || '').toLowerCase().includes(s) ||
        (v.account || '').toLowerCase().includes(s) ||
        v.videoId.includes(s)
      ))
      .slice(0, 8)
  }, [q, videos, boost])

  async function add(v) {
    if (busy) return
    setBusy(true)
    try { await onAdd(v, code.trim() || null) } finally { setBusy(false) }
  }

  return (
    <div className="bg-surface rounded-2xl border border-line/10 p-4 shadow-sm mb-3 space-y-2.5">
      <div className="relative">
        <Search className="w-4 h-4 text-ink-faint absolute left-3 top-1/2 -translate-y-1/2" />
        <input autoFocus value={q} onChange={e => setQ(e.target.value)}
          placeholder="Cari video: judul, akun kreator, atau video ID…"
          className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface2 border border-line/15 text-ink text-sm" />
      </div>
      <input value={code} onChange={e => setCode(e.target.value)}
        placeholder="Kode boost / spark code (opsional — bisa diisi nanti)"
        className="w-full px-3 py-2 rounded-lg bg-surface2 border border-line/15 text-ink text-sm font-mono" />
      {q.trim() && (cands.length === 0 ? (
        <p className="text-xs text-ink-faint py-2 text-center">
          Tidak ketemu — video mungkin sudah ada di pipeline, atau di luar rentang tanggal terpilih.
        </p>
      ) : (
        <div className="space-y-1">
          {cands.map(v => (
            <button key={v.videoId} onClick={() => add(v)} disabled={busy}
              className="w-full flex items-center gap-3 px-2.5 py-2 rounded-lg hover:bg-fill/5 text-left disabled:opacity-50">
              <VideoThumb videoId={v.videoId} productId={v.productId} account={v.account} title={v.title} size="table" />
              <div className="flex-1 min-w-0">
                <VideoLabel title={v.title} account={v.account} videoId={v.videoId} compact />
              </div>
              <span className="text-xs text-ink-faint flex-shrink-0">{fmtRp(v.lifetime.revenue)}</span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-accent text-white text-xs font-medium flex-shrink-0">
                <Plus className="w-3 h-3" /> {code.trim() ? 'Tambah + kode' : 'Tambah'}
              </span>
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}

// Kartu satu video di pipeline (20 Des 2026, versi ringkas): SATU tombol utama per
// keadaan — Tempel kode → Ajukan → Menunggu di lonceng — dan kotak kode disembunyikan
// begitu terisi (cukup ujung kodenya). Catatan, status manual, rentang boost & hapus
// pindah ke panel "Detail".
function BoostRow({ b, daily, onUpdate, onRemove, diLonceng = false, onAjukan, mengajukan = false, sibuk = false, hasil = null }) {
  const [code, setCode] = useState(b.boost_code || '')
  const [note, setNote] = useState(b.note || '')
  const [copied, setCopied] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [salinOutreach, setSalinOutreach] = useState(false)
  const [detail, setDetail] = useState(false)   // panel Detail terbuka
  const [tempel, setTempel] = useState(false)   // kotak tempel kode terbuka (video belum berkode)
  const meta = statusMeta(b.status)
  const pk = b.status === 'diminta' || b.status === 'ada_kode' ? PIKAT_STATUS[b.pikat_status] : null
  const outreach = () => {
    const teks = `@${b.tiktok_account || '?'} — ${String(b.video_title || '').slice(0, 80)} — https://www.tiktok.com/@${String(b.tiktok_account || '').split(/[\s|]/)[0]}/video/${b.video_id}`
    navigator.clipboard?.writeText(teks)
    setSalinOutreach(true); setTimeout(() => setSalinOutreach(false), 1500)
  }
  const dirty = code !== (b.boost_code || '') || note !== (b.note || '')
  const win = boostWindow(b)
  const kodeTersimpan = String(b.boost_code || '').trim()

  const copy = () => {
    const k = code || kodeTersimpan
    if (!k) return
    navigator.clipboard?.writeText(k)
    setCopied(true); setTimeout(() => setCopied(false), 1500)
  }
  // Isi kode → auto-naikkan status ke 'ada_kode' bila masih 'diminta'.
  const saveCode = () => {
    const nextStatus = b.status === 'diminta' && code.trim() ? 'ada_kode' : b.status
    return onUpdate(b.video_id, { boostCode: code.trim() || null, note: note.trim() || null, status: nextStatus })
  }
  // Ajukan langsung ke 🔔 — kode yang baru ditempel disimpan dulu.
  const aktif = ['diminta', 'ada_kode'].includes(b.status)
  const ajukanIni = async () => {
    if (dirty) { try { await saveCode() } catch { /* tetap ajukan; galat simpan tampil lewat konteks */ } }
    setTempel(false)
    onAjukan?.(b, code.trim())
  }

  // Satu tombol utama sesuai keadaan.
  let utama = null
  if (aktif && diLonceng) {
    utama = (
      <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-blue-500/15 text-blue-300 whitespace-nowrap"
        title="Ikatan menunggu persetujuan di lonceng (🔔) di kanan atas">
        <BellRing className="w-3.5 h-3.5" /> Menunggu di lonceng
      </span>
    )
  } else if (aktif && kodeTersimpan) {
    utama = (
      <button onClick={ajukanIni} disabled={mengajukan || sibuk || !code.trim()}
        title="Kode dipratinjau (read-only), dicek milik video ini, lalu masuk lonceng — setujui di 🔔 untuk mengikat"
        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap">
        {mengajukan ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        {mengajukan ? 'Memeriksa kode…' : 'Ajukan'}
      </button>
    )
  } else if (aktif && !tempel) {
    utama = (
      <button onClick={() => setTempel(true)}
        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold border border-accent/40 text-accent hover:bg-accent/10 whitespace-nowrap">
        <Plus className="w-4 h-4" /> Tempel kode
      </button>
    )
  }

  return (
    <div className="bg-surface rounded-2xl border border-line/10 p-3.5 shadow-sm">
      <div className="flex items-start gap-3">
        <VideoThumb videoId={b.video_id} account={b.tiktok_account} title={b.video_title} />
        <div className="flex-1 min-w-0">
          <VideoLabel title={b.video_title} account={b.tiktok_account} videoId={b.video_id} compact linkVideo />
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            <span className={`px-2 py-0.5 rounded-md text-xs font-semibold ${STATUS_TONE[meta.tone]}`}>{meta.label}</span>
            <BoostStatusBadge b={b} />
            {win && <span className="text-xs text-ink-faint">{fmtD(win.start)} {win.ongoing ? '→ kini' : `– ${fmtD(win.end)}`} · {win.lengthDays} hari</span>}
            {!win && b.roas != null && <span className="text-xs text-ink-faint">ROAS {(+b.roas).toFixed(1)}x</span>}
            {pk && <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${pk.tone}`} title={pk.sub(b) || ''}>Pikat: {pk.label}</span>}
            {b.pikat_status === 'bukan_pikat' && aktif && (
              <button onClick={outreach} className="text-[11px] font-semibold text-blue-400 hover:text-blue-300">
                {salinOutreach ? '✓ tersalin' : 'salin untuk outreach'}
              </button>
            )}
            {b.status === 'diminta' && !b.pikat_status && (
              <span className="text-[11px] text-ink-faint">Pikat: menunggu dicek</span>
            )}
          </div>
          {/* Kode terisi = cukup ujungnya; kotak lengkapnya di Detail. */}
          {(kodeTersimpan || b.note) && (
            <div className="flex items-center gap-3 mt-1.5 text-[11.5px] text-ink-faint min-w-0">
              {kodeTersimpan && (
                <button onClick={copy} title="Salin kode lengkap" className="inline-flex items-center gap-1 font-mono hover:text-ink flex-shrink-0">
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />} kode …{kodeTersimpan.slice(-8)}
                </button>
              )}
              {b.note && <span className="truncate">📝 {b.note}</span>}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {utama}
          <button onClick={() => setDetail(d => !d)} aria-expanded={detail}
            className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors ${detail ? 'border-line/25 text-ink bg-fill/5' : 'border-line/15 text-ink-muted hover:text-ink'}`}>
            Detail <ChevronDown className={`w-3.5 h-3.5 transition-transform ${detail ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {hasil && (
        <p className={`text-[11.5px] mt-2 ${hasil.ok ? 'text-emerald-400' : 'text-red-400'}`}>
          {hasil.ok ? '✓ ' : 'Gagal mengajukan: '}{hasil.msg}
        </p>
      )}

      {/* Video belum berkode: tempel → Ajukan (disimpan dulu otomatis). */}
      {tempel && !kodeTersimpan && aktif && (
        <div className="flex items-center gap-2 mt-3">
          <input autoFocus value={code} onChange={e => setCode(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && code.trim()) ajukanIni(); if (e.key === 'Escape') setTempel(false) }}
            placeholder="Tempel kode boost / spark code dari kreator…"
            className="flex-1 px-3 py-2 rounded-lg bg-surface2 border border-line/15 text-ink text-sm font-mono" />
          <button onClick={ajukanIni} disabled={!code.trim() || mengajukan || sibuk}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap">
            {mengajukan ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Ajukan
          </button>
          <button onClick={() => { saveCode(); setTempel(false) }} disabled={!code.trim()}
            className="px-2.5 py-2 rounded-lg text-xs text-ink-muted hover:text-ink disabled:opacity-40 whitespace-nowrap">Simpan saja</button>
          <button onClick={() => { setTempel(false); setCode(b.boost_code || '') }} aria-label="Tutup" className="text-ink-faint hover:text-ink"><X className="w-4 h-4" /></button>
        </div>
      )}

      {b.boost_start && <BoostPerfPanel b={b} daily={daily} />}

      {detail && (
        <div className="mt-3 pt-3 border-t border-line/10 space-y-2.5">
          <div className="relative">
            <input value={code} onChange={e => setCode(e.target.value)} placeholder="Kode boost / spark code dari kreator…"
              className="w-full px-3 py-2 pr-9 rounded-lg bg-surface2 border border-line/15 text-ink text-sm font-mono" />
            {code && (
              <button onClick={copy} title="Salin kode" className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-faint hover:text-accent">
                {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              </button>
            )}
          </div>
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="Catatan (opsional) — mis. sudah diserahkan ke tim Ads"
            className="w-full px-3 py-2 rounded-lg bg-surface2 border border-line/15 text-ink text-sm" />
          {pk?.sub(b) && <p className="text-[11px] text-ink-faint">Pikat: {pk.sub(b)}</p>}

          <div className="flex items-center gap-3 flex-wrap">
            <label className="flex items-center gap-1.5 text-xs text-ink-muted">
              Status
              <select value={b.status} onChange={e => onUpdate(b.video_id, { status: e.target.value })}
                className="px-2 py-1 rounded-lg bg-surface2 border border-line/15 text-ink text-xs">
                {STATUS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
            {/* Rentang boost — tanggal disimpan langsung saat diubah */}
            <CalendarClock className="w-4 h-4 text-ink-faint flex-shrink-0" />
            <label className="flex items-center gap-1.5 text-xs text-ink-muted">
              Mulai boost
              <input type="date" value={b.boost_start || ''}
                onChange={e => onUpdate(b.video_id, { boostStart: e.target.value || null })}
                className="px-2 py-1 rounded-lg bg-surface2 border border-line/15 text-ink text-xs" />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-ink-muted">
              Berakhir
              <input type="date" value={b.boost_end || ''} min={b.boost_start || undefined}
                onChange={e => onUpdate(b.video_id, { boostEnd: e.target.value || null })}
                className="px-2 py-1 rounded-lg bg-surface2 border border-line/15 text-ink text-xs" />
            </label>
            {b.boost_start && <span className="text-[10px] text-ink-faint">kosongkan "Berakhir" = masih berlangsung</span>}
            <div className="ml-auto flex items-center gap-2">
              {confirm ? (
                <>
                  <button onClick={() => onRemove(b.video_id)} className="px-2 py-1 rounded-lg bg-red-500 text-white text-xs">Hapus dari pipeline</button>
                  <button onClick={() => setConfirm(false)} className="px-2 py-1 rounded-lg text-ink-muted text-xs">Batal</button>
                </>
              ) : (
                <button onClick={() => setConfirm(true)} className="inline-flex items-center gap-1 text-xs text-ink-faint hover:text-red-500">
                  <Trash2 className="w-3.5 h-3.5" /> Hapus
                </button>
              )}
              {dirty && (
                <button onClick={saveCode} className="px-3 py-1.5 rounded-lg bg-accent text-white text-sm font-medium">Simpan</button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
