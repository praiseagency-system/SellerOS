// Spark Binding (Execute Layer E1) — Boost Center.
// Alur aman: tempel kode → PRATINJAU (tt_video_info_get, read-only; kamu lihat
// video mana yang akan diikat) → Ajukan (masuk antrean 🔔) → Setujui → apply +
// read-back. Tabel bawah = sumber kebenaran ikatan (tt_video_list_get).
import { TableScroll, usePaged, Pager } from '../ui/DataTable'
import { useState, useEffect, useCallback } from 'react'
import { Loader2, RefreshCw, Send, AlertCircle, CheckCircle2, Copy, Check } from 'lucide-react'
import { fetchSparkInfo, fetchSparkList, bindSparkNow, unbindSparkNow } from '../../data/gmvmaxSpark'
import { listImports, loadCreatives } from '../../data/gmvmaxImports'
import { fmtRpC, tiktokVideoUrl } from './ui'
import PikatInboxSection from './PikatInboxSection'
import VideoThumb from './VideoThumb'
import { loadBindTimes } from '../../data/gmvmaxSparkAuth'
import { izinInfo, waktuIkat } from '../../utils/sparkBindTime'
import { cocokCari } from '../../utils/boostSearch'

// Kartu panel strategi supply (E2).
const PANEL_TONE = {
  amber: 'border-amber-500/25 bg-amber-500/5',
  blue: 'border-blue-500/25 bg-blue-500/5',
  red: 'border-red-500/25 bg-red-500/5',
}
function SupplyPanel({ tone, title, sub, action, children }) {
  return (
    <div className={`rounded-xl border p-3 ${PANEL_TONE[tone]}`}>
      <div className="flex items-center justify-between gap-2 mb-0.5">
        <p className="text-xs font-semibold text-ink-strong truncate">{title}</p>
        {action || null}
      </div>
      <p className="text-[10px] text-ink-faint leading-snug mb-2">{sub}</p>
      <div className="space-y-1">{children}</div>
    </div>
  )
}

// Respons TikTok bentuknya longgar — gali field umum dengan aman.
const pickItemId = (info) => info?.item_id || info?.item_info?.item_id || info?.video_info?.item_id || null
const pickTitle = (info) => info?.text || info?.item_info?.text || info?.video_info?.title || info?.title || ''
const pickAuthor = (info) => info?.user_name || info?.item_info?.user_name || info?.author_name || ''
const cocokTerikat = (kata, it) => cocokCari(kata, it.item_info?.item_id ?? it.item_id, it.item_info?.text, it.user_info?.tiktok_name, it.item_info?.auth_code)

// Alur bertahap Boost Center (3 Des 2026) — menggantikan 4 tab. Tahap dipegang
// BoostPage (strip alur): kandidat · diminta · masuk · siap · lonceng · terikat.
// Komponen ini mengisi tahap Spark: kotak kode Pikat (masuk/siap/lonceng, selalu
// hidup supaya jumlahnya terhitung), tempel kode manual (masuk), dan daftar
// video ter-otorisasi + panel kedaluwarsa (terikat). Panel supply "butuh izin" &
// "pilar" tampil di tahap kandidat. Isi tahap milik halaman lewat `children`.
// `kata` = pencarian Boost Center (utils/boostSearch) — menyaring daftar terikat & kotak Pikat.
export default function SparkBindingSection({ stage = 'masuk', onInboxCounts, onTerikat, kata = null, children = null }) {
  const [codes, setCodes] = useState('')
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState([])   // [{code, ok, msg}]
  const [list, setList] = useState(null)       // daftar terikat
  const [listErr, setListErr] = useState(null)
  const [loadingList, setLoadingList] = useState(false)

  // Peta video_id → campaign yang MEMAKAI video itu (dari snapshot creatives
  // terbaru — rotasi nyata, bukan konfigurasi). AUTO_SELECTION tak menyimpan
  // daftar eksplisit, jadi report harian adalah satu-satunya sumber kebenaran.
  const [campMap, setCampMap] = useState(new Map())
  const [creatives, setCreatives] = useState([]) // baris Video snapshot terbaru (panel E2)
  const [snapDate, setSnapDate] = useState(null)
  const [copied, setCopied] = useState(null)
  const [loadedAt, setLoadedAt] = useState(0) // timestamp muat daftar (utk hitung sisa hari otorisasi)
  const [bindTimes, setBindTimes] = useState(null) // kapan diikat (lihat loadBindTimes)
  const [urut, setUrut] = useState('baru')         // baru = terbaru diikat · habis = segera habis
  const [fStatus, setFStatus] = useState('semua')  // semua · aktif · soon · expired · lain

  const loadList = useCallback(async () => {
    setLoadingList(true); setListErr(null)
    try {
      const [first, imports, times] = await Promise.all([
        fetchSparkList({ page: 1 }), listImports(), loadBindTimes().catch(() => null),
      ])
      // Semua halaman (dulu hanya halaman 1 = 50 dari 125). Maks 20 halaman.
      const semua = [...(first?.list || [])]
      const totalPage = Math.min(first?.page_info?.total_page || 1, 20)
      // Halaman berikutnya gagal (batas laju / jaringan) tak boleh menghapus halaman
      // yang sudah didapat — daftar tetap tampil, galatnya disebut.
      let gagalHalaman = null
      for (let p = 2; p <= totalPage; p++) {
        try {
          const next = await fetchSparkList({ page: p })
          semua.push(...(next?.list || []))
        } catch (e) { gagalHalaman = `Halaman ${p}/${totalPage} gagal dimuat: ${e.message}`; break }
      }
      if (gagalHalaman) setListErr(gagalHalaman)
      setList({ ...first, list: semua }); setLoadedAt(Date.now())
      if (times) setBindTimes(times)
      const latest = imports?.[0]
      if (latest) {
        setSnapDate(latest.snapshot_date || null)
        const rows = await loadCreatives([latest.id])
        const vids = rows.filter(c => c.creativeType === 'Video' && c.videoId)
        setCreatives(vids)
        const m = new Map()
        for (const c of vids) {
          if (!c.campaignName) continue
          if (!m.has(c.videoId)) m.set(c.videoId, new Map())
          // Satu campaign sekali; simpan status delivery-nya.
          if (!m.get(c.videoId).has(c.campaignName)) m.get(c.videoId).set(c.campaignName, c.status)
        }
        setCampMap(m)
      }
    } catch (e) { setListErr(e.message) }
    finally { setLoadingList(false) }
  }, [])
  useEffect(() => { const t = setTimeout(loadList, 0); return () => clearTimeout(t) }, [loadList])
  // Jumlah video ter-otorisasi → strip alur: undefined = memuat, null = gagal dimuat.
  // Saat mencari: jumlah yang cocok saja.
  useEffect(() => {
    if (list) onTerikat?.(kata ? (list.list || []).filter(it => cocokTerikat(kata, it)).length : (list.page_info?.total_number ?? (list.list || []).length))
    else onTerikat?.(loadingList ? undefined : null)
  }, [list, loadingList, onTerikat, kata])

  async function copyCode(id, code) {
    try { await navigator.clipboard.writeText(code); setCopied(id); setTimeout(() => setCopied(null), 1600) } catch { /* clipboard ditolak browser */ }
  }

  async function submit() {
    const items = [...new Set(codes.split('\n').map(s => s.trim()).filter(Boolean))]
    if (!items.length) return
    setBusy(true); setResults([])
    const out = []
    for (const code of items) {
      try {
        // 1) Pratinjau read-only — memvalidasi kode & mengungkap videonya.
        let info = null
        try { info = await fetchSparkInfo(code) } catch (e) { throw new Error(`kode tak valid / tak bisa dipratinjau: ${e.message}`, { cause: e }) }
        const videoId = pickItemId(info)
        const title = pickTitle(info)
        // 2) LANGSUNG ikat — approval dibuat & disetujui atas nama kamu (audit
        //    utuh: baris approval + log otomatis + kill switch tetap berlaku).
        const r = await bindSparkNow({ authCode: code, videoId, videoTitle: title, author: pickAuthor(info) })
        const verified = r?.read_back?.verified === true
        out.push({ code, ok: true, msg: `terikat${verified ? ' ✓ terverifikasi' : ''}${videoId ? ` · video ${videoId}` : ''}${title ? ` · ${title.slice(0, 60)}` : ''}` })
      } catch (e) {
        out.push({ code, ok: false, msg: e.message })
      }
      setResults([...out])
    }
    if (out.some(r => r.ok)) {
      setCodes(items.filter(c => !out.find(r => r.code === c && r.ok)).join('\n'))
      loadList() // daftar terikat berubah — segarkan
    }
    setBusy(false)
  }

  // Lepas ikatan: konfirmasi dua-langkah di baris (klik "Lepas" → "Yakin?").
  const [confirmUnbind, setConfirmUnbind] = useState(null) // item_id
  const [unbinding, setUnbinding] = useState(null)
  async function doUnbind(id, title) {
    setUnbinding(id); setListErr(null)
    try {
      await unbindSparkNow({ videoId: String(id), videoTitle: title || '' })
      setConfirmUnbind(null)
      await loadList()
    } catch (e) { setListErr(`Lepas ikatan gagal: ${e.message}`) }
    finally { setUnbinding(null) }
  }

  const idOf = (it) => String(it.item_info?.item_id ?? it.item_id ?? '')
  const rows = [...(list?.list || [])].sort((a, b) => {
    if (urut === 'habis') {
      const ha = izinInfo(a.auth_info, loadedAt).habisMs ?? Infinity
      const hb = izinInfo(b.auth_info, loadedAt).habisMs ?? Infinity
      return ha - hb
    }
    return waktuIkat(idOf(b), bindTimes).ms - waktuIkat(idOf(a), bindTimes).ms
  })

  // ── Panel strategi supply (E2) — dihitung dari data yang sudah dimuat ──────
  const boundIds = new Set(rows.map(it => String(it.item_info?.item_id ?? it.item_id ?? '')))
  // GAP: TikTok sendiri menandai "mau kupakai tapi belum diizinkan kreator".
  const gap = creatives.filter(c => c.status === 'AUTHORIZATION_NEEDED')
  // PILAR: penyumbang revenue via jalur AFFILIATE (rapuh — bisa putus sepihak)
  // yang belum diamankan kode → kandidat minta kode 60/365 hari.
  const pilar = creatives
    .filter(c => c.authType === 'AFFILIATE' && (c.grossRevenue || 0) > 0 && !boundIds.has(String(c.videoId)))
    .sort((a, b) => (b.grossRevenue || 0) - (a.grossRevenue || 0))
  // KEDALUWARSA: otorisasi aktif yang habis ≤7 hari (minta kreator perpanjang
  // dari Ad settings — TANPA kode baru) + hitungan EXPIRED utk bersih-bersih.
  const soon = rows.filter(it => {
    if (it.auth_info?.ad_auth_status !== 'AUTHORIZED' || !it.auth_info?.auth_end_time) return false
    const end = new Date(it.auth_info.auth_end_time.replace(' ', 'T'))
    const days = (end - loadedAt) / 86400000
    return days >= 0 && days <= 7
  })
  const expiredCount = rows.filter(it => it.auth_info?.ad_auth_status === 'EXPIRED').length

  // Saringan status tabel. "Segera habis" = himpunan `soon` yang sama dengan
  // panel merah di atas (irisan dari Aktif, bukan status tersendiri).
  const statusOf = (it) => it.auth_info?.ad_auth_status
  const soonSet = new Set(soon)
  const SARING = {
    semua: () => true,
    aktif: (it) => statusOf(it) === 'AUTHORIZED',
    soon: (it) => soonSet.has(it),
    expired: (it) => statusOf(it) === 'EXPIRED',
    lain: (it) => statusOf(it) !== 'AUTHORIZED' && statusOf(it) !== 'EXPIRED',
  }
  const hitung = Object.fromEntries(Object.entries(SARING).map(([k, fn]) => [k, rows.filter(fn).length]))
  const CHIP = [
    { id: 'semua', label: 'Semua', angka: 'text-ink-muted' },
    { id: 'aktif', label: 'Aktif', angka: 'text-emerald-400' },
    { id: 'soon', label: 'Segera habis ≤7 hr', angka: 'text-amber-400' },
    { id: 'expired', label: 'Expired', angka: 'text-red-400' },
    { id: 'lain', label: 'Lainnya', angka: 'text-ink-faint', sembunyiJikaNol: true },
  ].filter(c => !(c.sembunyiJikaNol && hitung[c.id] === 0))
  const shown = rows.filter(SARING[fStatus] || SARING.semua).filter(it => cocokTerikat(kata, it))
  const pg = usePaged(shown)

  async function copyOutreach(items, mode) {
    const lines = mode === 'soon'
      ? items.map(it => `@${it.user_info?.tiktok_name || '?'} — habis ${it.auth_info?.auth_end_time?.slice(0, 10)} — video ${it.item_info?.item_id}`)
      : items.map(c => `@${c.tiktokAccount || '?'} — ${String(c.videoTitle || '').slice(0, 70)} — ${tiktokVideoUrl(c.videoId, c.tiktokAccount) || c.videoId}`)
    try { await navigator.clipboard.writeText(lines.join('\n')); setCopied(mode); setTimeout(() => setCopied(null), 1600) } catch { /* clipboard ditolak */ }
  }

  return (
    <section>
      {/* ── Panel strategi supply (E2): Gap · Pilar · Kedaluwarsa ── */}
      {((stage === 'kandidat' && (gap.length > 0 || pilar.length > 0)) || (stage === 'terikat' && (soon.length > 0 || expiredCount > 0))) && (
        <div className={`grid ${stage === 'kandidat' ? 'md:grid-cols-2' : 'md:grid-cols-1'} gap-3 mb-3`}>
          {stage === 'kandidat' && <>
          <SupplyPanel tone="amber" title={`Butuh izin · ${gap.length}`}
            sub={`TikTok mau memakai video ini tapi kreator belum memberi izin${snapDate ? ` (snapshot ${snapDate})` : ''}`}
            action={gap.length > 0 && (
              <button onClick={() => copyOutreach(gap, 'gap')} className="text-[10px] text-blue-400 hover:text-blue-300">
                {copied === 'gap' ? '✓ tersalin' : `salin daftar outreach (${gap.length})`}
              </button>
            )}>
            {gap.slice(0, 5).map(c => (
              <a key={c.videoId} href={tiktokVideoUrl(c.videoId, c.tiktokAccount) || '#'} target="_blank" rel="noreferrer"
                className="block text-[11px] text-ink-muted hover:text-ink truncate">
                @{c.tiktokAccount || '?'} · {String(c.videoTitle || c.videoId).slice(0, 48)}
              </a>
            ))}
          </SupplyPanel>

          <SupplyPanel tone="blue" title={`Pilar tak terlindungi · ${pilar.length}`}
            sub="Penyumbang revenue via jalur affiliate (bisa putus sepihak) — amankan dgn kode 60/365 hari"
            action={pilar.length > 0 && (
              <button onClick={() => copyOutreach(pilar.slice(0, 20), 'pilar')} className="text-[10px] text-blue-400 hover:text-blue-300">
                {copied === 'pilar' ? '✓ tersalin' : `salin top ${Math.min(pilar.length, 20)} utk outreach`}
              </button>
            )}>
            {pilar.slice(0, 5).map(c => (
              <p key={c.videoId} className="text-[11px] text-ink-muted truncate">
                @{c.tiktokAccount || '?'} · <span className="text-emerald-400 font-mono">{fmtRpC(c.grossRevenue)}</span> · {String(c.videoTitle || '').slice(0, 34)}
              </p>
            ))}
          </SupplyPanel>

          </>}
          {stage === 'terikat' && (
          <SupplyPanel tone="red" title={`Otorisasi habis ≤7 hari · ${soon.length}`}
            sub={`Minta kreator PERPANJANG dari Ad settings (tanpa kode baru)${expiredCount ? ` · ${expiredCount} sudah EXPIRED — bersihkan via Lepas` : ''}`}
            action={soon.length > 0 && (
              <button onClick={() => copyOutreach(soon, 'soon')} className="text-[10px] text-blue-400 hover:text-blue-300">
                {copied === 'soon' ? '✓ tersalin' : `salin daftar (${soon.length})`}
              </button>
            )}>
            {soon.slice(0, 5).map((it, i) => (
              <p key={i} className="text-[11px] text-ink-muted truncate">
                @{it.user_info?.tiktok_name || '?'} · habis <span className="text-red-300 font-mono">{it.auth_info?.auth_end_time?.slice(0, 10)}</span>
              </p>
            ))}
          </SupplyPanel>
          )}
        </div>
      )}

      {/* Kode spark dari Pikat — selalu hidup (menghitung tahap), tampil di masuk/siap/lonceng/abaikan */}
      <PikatInboxSection boundIds={boundIds} onBound={loadList} stage={stage} onCounts={onInboxCounts} kata={kata} />

      {stage === 'masuk' && (<>
      <div className="bg-surface rounded-2xl border border-line/10 p-4 space-y-3">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-ink-faint">Tempel kode manual</p>
        <div className="flex items-start gap-2.5">
          <textarea value={codes} onChange={e => setCodes(e.target.value)} rows={2} disabled={busy}
            placeholder={'Tempel kode spark di sini — satu kode per baris'}
            className="flex-1 bg-surface2 border border-line/15 rounded-xl px-3 py-2.5 text-xs text-ink font-mono resize-y placeholder:text-ink-faint focus:outline-none focus:border-blue-500/40" />
          <button onClick={submit} disabled={busy || !codes.trim()}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 transition-colors whitespace-nowrap">
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />} Pratinjau &amp; Ajukan
          </button>
        </div>
        <p className="text-[11px] text-ink-faint leading-relaxed">
          Kode dipratinjau dulu (read-only), lalu <span className="text-ink-muted font-medium">langsung diikat</span> ke
          ad account — setiap ikatan tetap tercatat penuh di antrean persetujuan &amp; Log Optimasi, dan tunduk pada
          kill switch di Pengaturan.
        </p>
        {results.length > 0 && (
          <div className="space-y-1.5">
            {results.map((r, i) => (
              <p key={i} className={`text-[11px] flex items-start gap-1.5 ${r.ok ? 'text-green-300' : 'text-red-300'}`}>
                {r.ok ? <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" /> : <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />}
                <span className="min-w-0"><span className="font-mono">…{r.code.slice(-8)}</span> — {r.msg}</span>
              </p>
            ))}
          </div>
        )}

      </div>
      </>)}

      {stage === 'terikat' && (
      <div className="bg-surface rounded-2xl border border-line/10 p-4 space-y-3">
        {/* Daftar terikat — sumber kebenaran tt_video_list_get */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-ink-faint">
              Video ter-otorisasi ke ad account {list?.page_info?.total_number != null && `· ${list.page_info.total_number}`}
            </p>
            <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-[11px] text-ink-faint">
              Urutkan
              <select value={urut} onChange={e => setUrut(e.target.value)}
                className="bg-surface2 border border-line/15 rounded-lg px-2 py-1 text-[11px] text-ink">
                <option value="baru">Terbaru diikat</option>
                <option value="habis">Segera habis</option>
              </select>
            </label>
            <button onClick={loadList} disabled={loadingList}
              className="flex items-center gap-1 text-[11px] text-ink-muted hover:text-ink disabled:opacity-40">
              {loadingList ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />} Muat ulang
            </button>
            </div>
          </div>
          {rows.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mb-2">
              {CHIP.map(c => (
                <button key={c.id} onClick={() => setFStatus(c.id)} aria-pressed={fStatus === c.id}
                  className={`px-2.5 py-1 rounded-full border text-[11px] transition-colors ${fStatus === c.id
                    ? 'border-blue-500/40 bg-blue-500/15 text-blue-300'
                    : 'border-line/15 text-ink-muted hover:text-ink hover:border-line/30'}`}>
                  {c.label} <span className={`font-mono font-semibold ${c.angka}`}>{hitung[c.id]}</span>
                </button>
              ))}
            </div>
          )}
          {listErr && <p className="text-[11px] text-red-300">{listErr}</p>}
          {!listErr && rows.length > 0 && shown.length === 0 && (
            <p className="text-[11px] text-ink-faint">{kata ? 'Tidak ada video terikat yang cocok dengan pencarian.' : 'Tidak ada video dengan status ini.'}</p>
          )}
          {!listErr && rows.length === 0 && !loadingList && (
            <p className="text-[11px] text-ink-faint">Belum ada Spark post ter-otorisasi (atau daftar belum dimuat).</p>
          )}
          {shown.length > 0 && (
            <div className="">
              <TableScroll stickyFirst>
              <table className="w-full text-[11.5px]">
                <thead><tr className="text-left text-ink-faint">
                  <th className="py-1.5 pr-3 font-semibold">Video</th>
                  <th className="py-1.5 pr-3 font-semibold">Akun</th>
                  <th className="py-1.5 pr-3 font-semibold">Dipakai campaign</th>
                  <th className="py-1.5 pr-3 font-semibold">Kode</th>
                  <th className="py-1.5 pr-3 font-semibold">Status</th>
                  <th className="py-1.5 pr-3 font-semibold" title="Izin kreator (mulai → habis) dan kapan video diikat ke ad account">Izin &amp; diikat</th>
                  <th className="py-1.5 font-semibold"></th>
                </tr></thead>
                <tbody>
                  {pg.paged.map((it, i) => {
                    // Bentuk nyata respons (diverifikasi runtime): item_info.{item_id,text},
                    // user_info.tiktok_name, auth_info.{ad_auth_status,auth_end_time},
                    // video_info.poster_url (thumbnail).
                    const id = it.item_info?.item_id || it.item_id
                    const authStatus = it.auth_info?.ad_auth_status || '—'
                    const tone = authStatus === 'AUTHORIZED' ? 'bg-emerald-500/15 text-emerald-400'
                      : authStatus === 'EXPIRED' ? 'bg-red-500/15 text-red-400' : 'bg-fill/10 text-ink-faint'
                    return (
                      <tr key={id || i} className="border-t border-line/5">
                        <td className="py-1.5 pr-3">
                          <div className="flex items-center gap-2 min-w-0">
                            {/* Poster dari TikTok bila ada; kalau tidak, thumbnail oEmbed (ukuran sama). */}
                            {it.video_info?.poster_url ? (
                              <img src={it.video_info.poster_url} alt="" loading="lazy"
                                className="w-9 h-[3.25rem] rounded-lg object-cover border border-line/10 flex-shrink-0" />
                            ) : <VideoThumb videoId={String(id || '')} account={it.user_info?.tiktok_name} title={it.item_info?.text} size="table" />}
                            <div className="min-w-0">
                              <p className="text-ink truncate max-w-[340px]">{it.item_info?.text?.trim() || '(tanpa judul)'}</p>
                              <p className="font-mono text-ink-faint">{id}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-1.5 pr-3 text-ink-muted whitespace-nowrap">{it.user_info?.tiktok_name || '—'}</td>
                        <td className="py-1.5 pr-3">
                          {campMap.has(String(id)) ? (
                            <div className="flex flex-wrap gap-1 max-w-[220px]">
                              {[...campMap.get(String(id)).entries()].map(([name, st]) => (
                                <span key={name} title={st || ''}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium truncate max-w-[200px] ${st === 'Delivering' ? 'bg-blue-500/15 text-blue-400' : 'bg-fill/10 text-ink-muted'}`}>
                                  {name}
                                </span>
                              ))}
                            </div>
                          ) : <span className="text-ink-faint text-[10px]">belum di rotasi</span>}
                        </td>
                        <td className="py-1.5 pr-3">
                          {it.item_info?.auth_code ? (
                            <button onClick={() => copyCode(id, it.item_info.auth_code)} title={it.item_info.auth_code}
                              className="flex items-center gap-1 font-mono text-[10px] text-ink-muted hover:text-ink border border-line/15 rounded-md px-1.5 py-0.5">
                              {copied === id ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
                              …{it.item_info.auth_code.slice(-8)}
                            </button>
                          ) : '—'}
                        </td>
                        <td className="py-1.5 pr-3"><span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${tone}`}>{authStatus}</span></td>
                        <td className="py-1.5 pr-3 whitespace-nowrap">
                          {(() => {
                            const iz = izinInfo(it.auth_info, loadedAt)
                            const ik = waktuIkat(id, bindTimes)
                            const tone = iz.sisaHari == null ? 'text-ink-faint' : iz.sisaHari <= 0 ? 'text-red-400' : iz.sisaHari <= 7 ? 'text-amber-400' : 'text-ink-faint'
                            return (
                              <>
                                <p className="font-mono text-ink-muted">{iz.mulai || '—'} → {iz.habis || '—'}</p>
                                <p className="text-[10.5px]">
                                  <span className={tone}>{iz.sisaHari == null ? '' : iz.sisaHari <= 0 ? 'sudah habis' : `sisa ${iz.sisaHari} hr`}</span>
                                  {iz.durasiHari != null && <span className="text-ink-faint"> · izin {iz.durasiHari} hr</span>}
                                </p>
                                <p className={`text-[10.5px] ${ik.persis ? 'text-blue-300' : 'text-ink-faint'}`}>{ik.label}</p>
                              </>
                            )
                          })()}
                        </td>
                        <td className="py-1.5 whitespace-nowrap">
                          {authStatus === 'AUTHORIZED' && (
                            confirmUnbind === id ? (
                              <span className="inline-flex items-center gap-1">
                                <button disabled={unbinding === id} onClick={() => doUnbind(id, it.item_info?.text)}
                                  className="px-2 py-1 rounded-md text-[10px] font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-40">
                                  {unbinding === id ? '…' : 'Yakin? Lepas'}
                                </button>
                                <button onClick={() => setConfirmUnbind(null)} className="px-1.5 py-1 text-[10px] text-ink-faint hover:text-ink">batal</button>
                              </span>
                            ) : (
                              <button onClick={() => setConfirmUnbind(id)} title={campMap.has(String(id)) ? 'PERHATIAN: video ini sedang dipakai campaign — melepas ikatan menghentikan tayangnya.' : 'Lepas ikatan dari ad account'}
                                className="px-2 py-1 rounded-md text-[10px] font-semibold border border-red-500/25 text-red-400 hover:bg-red-500/10">
                                Lepas
                              </button>
                            )
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              </TableScroll>
              <Pager {...pg} unit="binding" />
            </div>
          )}
        </div>
      </div>
      )}

      {children}
    </section>
  )
}
