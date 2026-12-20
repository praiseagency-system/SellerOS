// Dokumen Report A4 — isi snapshot beku + teks tim. Dipakai halaman Report
// (in-app, bisa edit teks) dan link baca-saja untuk brand (/report?t=…), supaya
// yang dilihat brand PERSIS sama dengan yang ditinjau tim (pola Pikat
// ReportDocumentView).
//
// Kertas selalu putih (warna Tailwind biasa, bukan token tema) supaya tampilan
// layar = hasil cetak. Cetak/PDF: salinan dokumen dirender ke portal di <body>
// (.report-print-root); CSS @media print di index.css menyembunyikan seluruh
// aplikasi (sidebar, header, tombol) dan hanya mencetak halaman A4 ini.
import { createPortal } from 'react-dom'
import { QUADRANT_CONFIG } from '../../utils/quadrantUtils'
import { REPORT_TYPES, visiblePages, cleanTexts } from '../../utils/reportSnapshot'
import { fmtRpRingkas, fmtRp, fmtAngka } from '../../utils/format'
import { NA, isNum, koma, pct01, fmtVal, deltaOf, textLines, tagLabel } from '../../utils/reportFormat'

const tgl = (iso) => (iso ? new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const tglPendek = (ymd) => (ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) : '')
const lines = textLines

function Delta({ cur, prev, unit, goodDown = false }) {
  const d = deltaOf(cur, prev, unit, goodDown)
  if (!d) return <span className="text-gray-300">–</span>
  if (d.good === null) return <span className="text-gray-400">{d.text}</span>
  return <span className={d.good ? 'text-emerald-600' : 'text-red-600'}>{d.text}</span>
}

function Page({ n, total, brand, title, sub, children }) {
  return (
    <section className="doc-page bg-white text-gray-900 shadow-sm border border-gray-200 rounded-lg mx-auto mb-6 flex flex-col"
      style={{ width: '210mm', minHeight: '297mm', padding: '14mm 16mm' }}>
      <header className="flex items-center justify-between text-[10px] text-gray-400 border-b border-gray-100 pb-2 mb-5">
        <span className="truncate pr-4">{brand} · {sub}</span><span className="flex-shrink-0">{n} / {total}</span>
      </header>
      <h2 className="text-lg font-bold text-gray-900 mb-4">{title}</h2>
      <div className="flex-1">{children}</div>
      <footer className="text-[9.5px] text-gray-400 border-t border-gray-100 pt-2 mt-6">
        Disusun dengan SellerOS · Angka dibekukan saat report dibuat · Rahasia — untuk {brand}
      </footer>
    </section>
  )
}

function Kpi({ k }) {
  return (
    <div className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2.5" style={{ breakInside: 'avoid' }}>
      <p className="text-[10.5px] text-gray-500">{k.label}</p>
      <p className={`font-bold tabular-nums ${isNum(k.cur) ? 'text-base' : 'text-[12px] text-gray-400 py-0.5'}`}>{fmtVal(k.cur, k.unit)}</p>
      <p className="text-[10.5px] tabular-nums">
        <Delta cur={k.cur} prev={k.prev} unit={k.unit} goodDown={k.goodDown} />
        {isNum(k.prev) && <span className="text-gray-400"> · lalu {fmtVal(k.prev, k.unit)}</span>}
      </p>
    </div>
  )
}

function Empty({ text }) {
  return <div className="rounded-lg border border-dashed border-gray-200 bg-gray-50 px-4 py-6 text-center text-sm text-gray-500">{NA} — {text}</div>
}
const Dash = () => <p className="text-[10px] text-gray-400 mt-2">— = data tidak tersedia.</p>
const H3 = ({ children, className = '' }) => <h3 className={`text-sm font-bold mb-1.5 ${className}`}>{children}</h3>

function EditableText({ value, edit, onChange, rows = 4, placeholder }) {
  if (edit) {
    return (
      <textarea value={value} onChange={e => onChange(e.target.value)} rows={rows} placeholder={placeholder}
        className="no-print w-full border border-indigo-200 rounded-lg p-2 text-sm text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300" />
    )
  }
  return value.trim() ? null : <p className="no-print text-xs text-amber-600">{placeholder}</p>
}

// Grafik garis mingguan: periode ini (tebal) vs periode lalu (putus-putus).
function WeekChart({ weeks }) {
  const has = weeks.some(w => isNum(w.cur) || isNum(w.prev))
  if (!has) return <Empty text="tidak ada data mingguan untuk periode ini." />
  const vals = weeks.flatMap(w => [w.cur ?? 0, w.prev ?? 0])
  const max = Math.max(...vals, 1)
  const W = 640, H = 175
  const x = (i) => 50 + (weeks.length === 1 ? 285 : (i / (weeks.length - 1)) * 570)
  const y = (v) => 150 - (v / max) * 128
  const line = (k) => weeks.map((w, i) => (isNum(w[k]) ? `${x(i)},${y(w[k])}` : null)).filter(Boolean).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Tren per minggu periode ini dan periode lalu">
      {[0, 0.5, 1].map(f => <line key={f} x1="50" x2="620" y1={y(max * f)} y2={y(max * f)} stroke="#f1f1f1" />)}
      {[0.5, 1].map(f => <text key={f} x="0" y={y(max * f) + 4} fontSize="10" fill="#9ca3af">{fmtRpRingkas(max * f).replace('Rp ', '')}</text>)}
      <polyline points={line('prev')} fill="none" stroke="#9ca3af" strokeWidth="1.5" strokeDasharray="5 4" />
      <polyline points={line('cur')} fill="none" stroke="#4f46e5" strokeWidth="2.5" />
      {weeks.map((w, i) => (
        <g key={i}>
          {isNum(w.cur) && <>
            <circle cx={x(i)} cy={y(w.cur)} r="3" fill="#4f46e5" />
            <text x={x(i)} y={y(w.cur) - 8} fontSize="10" textAnchor="middle" fill="#374151">{fmtRpRingkas(w.cur).replace('Rp ', '')}</text>
          </>}
          <text x={x(i)} y="170" fontSize="9.5" textAnchor="middle" fill="#6b7280">{w.label.split(' (')[0]}</text>
        </g>
      ))}
    </svg>
  )
}

// Tabel produk generik: kolom opsional muncul bila ada baris yang punya nilainya.
function ProductTable({ rows, prevLabel, full = false }) {
  const any = (k) => rows.some(r => r[k] !== null && r[k] !== undefined)
  const money = full ? fmtRp : fmtRpRingkas
  const cols = [
    { h: 'Produk', w: '34%', left: true, cell: (r) => (
      <>
        <span className="font-medium block leading-snug" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }} title={r.name}>{r.name}</span>
        {(r.abc || r.marketplaces?.length) && <span className="block text-[9.5px] text-gray-500">{[r.abc && `Kelas ${r.abc}`, ...(r.marketplaces || [])].filter(Boolean).join(' · ')}</span>}
      </>
    ) },
    { h: 'GMV', w: '13%', cell: (r) => <span className="font-medium">{isNum(r.gmv) ? money(r.gmv) : '—'}</span> },
    { h: `vs ${prevLabel.split(' ')[0]}`, w: '10%', cell: (r) => <Delta cur={r.gmv} prev={r.prevGmv} unit="rp" /> },
    { h: 'Porsi', w: '8%', cell: (r) => pct01(r.share) },
    ...(any('orders') ? [{ h: 'Pesanan', w: '9%', cell: (r) => fmtVal(r.orders, 'num', { dense: true }) }] : []),
    ...(any('units') ? [{ h: 'Unit', w: '8%', cell: (r) => fmtVal(r.units, 'num', { dense: true }) }] : []),
    ...(any('cancelRate') ? [{ h: 'Batal', w: '8%', cell: (r) => <span className={isNum(r.cancelRate) && r.cancelRate >= 10 ? 'text-red-600 font-medium' : ''}>{isNum(r.cancelRate) ? `${koma(r.cancelRate, 0)}%` : '—'}</span> }] : []),
    ...(any('cost') ? [{ h: 'Biaya iklan', w: '11%', cell: (r) => (isNum(r.cost) ? money(r.cost) : '—') }] : []),
    ...(any('roas') ? [{ h: 'ROAS', w: '8%', cell: (r) => fmtVal(r.roas, 'x', { dense: true }) }] : []),
    ...(any('price') ? [{ h: 'Harga aktual', w: '11%', cell: (r) => (isNum(r.price) ? fmtRpRingkas(r.price) : '—') }] : []),
    ...(any('campaignPrice') ? [{ h: 'Harga campaign', w: '11%', cell: (r) => (isNum(r.campaignPrice) ? fmtRpRingkas(r.campaignPrice) : '—') }] : []),
    ...(any('margin') ? [{ h: 'Margin', w: '8%', cell: (r) => <span className={isNum(r.margin) && r.margin < 0 ? 'text-red-600 font-medium' : ''}>{isNum(r.margin) ? `${koma(r.margin, 0)}%` : '—'}</span> }] : []),
  ]
  return (
    <table className="w-full table-fixed text-[11px] border-collapse">
      <colgroup>{cols.map((c, i) => <col key={i} style={{ width: c.w }} />)}</colgroup>
      <thead>
        <tr className="text-[10px] text-gray-500 border-b border-gray-200 align-bottom">
          {cols.map((c, i) => <th key={i} className={`font-semibold leading-tight pb-1.5 ${c.left ? 'text-left' : 'text-right pl-1'}`}>{c.h}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={`${r.name}-${ri}`} className="border-t border-gray-100 align-top" style={{ breakInside: 'avoid' }}>
            {cols.map((c, i) => <td key={i} className={`py-1 ${c.left ? 'pr-2' : 'pl-1 text-right tabular-nums whitespace-nowrap'}`}>{c.cell(r)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function VideoTable({ rows, full = false }) {
  const money = full ? fmtRp : fmtRpRingkas
  return (
    <table className="w-full table-fixed text-[11px]">
      <colgroup><col style={{ width: '42%' }} /><col style={{ width: '18%' }} /><col style={{ width: '13%' }} /><col style={{ width: '13%' }} /><col style={{ width: '14%' }} /></colgroup>
      <thead><tr className="text-[10px] text-gray-500 border-b border-gray-200"><th className="text-left font-semibold pb-1">Video</th><th className="text-left font-semibold">Kreator</th><th className="text-right font-semibold">Omzet</th><th className="text-right font-semibold">Biaya</th><th className="text-right font-semibold">ROAS</th></tr></thead>
      <tbody>
        {rows.map(v => (
          <tr key={v.videoId} className="border-t border-gray-100 align-top" style={{ breakInside: 'avoid' }}>
            <td className="py-1 pr-2"><span className="block truncate" title={v.title}>{v.title || `Video ${v.videoId}`}</span></td>
            <td className="py-1 pr-2 truncate text-gray-600">{v.account ? `@${v.account.replace(/^@/, '')}` : 'Akun toko'}</td>
            <td className="py-1 text-right tabular-nums">{money(v.revenue)}</td>
            <td className="py-1 text-right tabular-nums">{money(v.cost)}</td>
            <td className="py-1 text-right tabular-nums">{fmtVal(v.roas, 'x', { dense: true })}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function CreatorList({ rows, empty, tone }) {
  if (!rows.length) return <p className="text-xs text-gray-400">{empty}</p>
  return rows.map(c => (
    <div key={c.account} className="flex justify-between gap-3 text-[11.5px] py-1 border-t border-gray-50">
      <span className="truncate">@{String(c.account).replace(/^@/, '')} <span className="text-gray-400">· {c.videoCount} video</span></span>
      <span className={`tabular-nums whitespace-nowrap ${tone}`}>{fmtRpRingkas(c.revenue)} · {fmtVal(c.roas, 'x', { dense: true })}</span>
    </div>
  ))
}

const ACTIONS_SHOWN = 6
const ACTION_LABEL = { selesai: 'Selesai', tunda: 'Tunda', naik: 'Naik ke Owner' }
const TAB_LABEL = { iklan: 'Iklan', campaign: 'Campaign', produk: 'Produk', lain: 'Lainnya' }

const DEFINITIONS = {
  store_monthly: [
    ['GMV', 'Total nilai pesanan sah (tidak batal) semua marketplace di Performa Toko.'],
    ['Pesanan', 'Jumlah nomor pesanan unik yang sah.'],
    ['AOV', 'GMV ÷ pesanan.'],
    ['Tingkat pembatalan', 'Pesanan batal ÷ (pesanan sah + pesanan batal).'],
    ['Kelas A/B/C', 'Pareto GMV kumulatif: A ≤ 80%, B ≤ 95%, C sisanya.'],
    ['Estimasi margin kotor', 'Margin bersih sebelum iklan per SKU dari Kalkulator × omzet SKU itu. SKU yang tak ada di Kalkulator tidak dihitung.'],
    ['Biaya iklan GMV Max', 'Total biaya iklan GMV Max di bulan ini (snapshot harian).'],
    ['Kuadran', 'Produk dikelompokkan menurut traffic & konversi (menu Kuadran).'],
  ],
  ads_gmvmax: [
    ['Biaya iklan', 'Total biaya GMV Max di rentang ini (jumlah snapshot harian).'],
    ['Omzet iklan', 'Gross revenue yang diatribusikan GMV Max.'],
    ['ROAS', 'Omzet iklan ÷ biaya iklan.'],
    ['Biaya per pesanan', 'Biaya iklan ÷ pesanan dari iklan.'],
    ['Channel', 'Video, Product card, atau Live (campaign bernama LIVE).'],
    ['Estimasi margin kotor', 'Margin rata-rata varian di Kalkulator × omzet iklan produk itu.'],
  ],
  campaign: [
    ['GMV SKU campaign', 'Omzet pesanan sah untuk varian yang ikut campaign (tidak dikecualikan), hanya di hari-hari periode campaign.'],
    ['Pembanding', 'Varian yang sama, pada hari yang sama banyaknya tepat sebelum periode pertama campaign.'],
    ['Harga aktual', 'Omzet ÷ unit terjual — harga yang benar-benar dibayar pembeli.'],
    ['Margin aktual', 'Laba sebelum iklan pada harga aktual (potongan marketplace & HPP dari Kalkulator) ÷ omzet.'],
    ['Pencocokan SKU', 'Varian dicocokkan ke pesanan lewat TikTok SKU ID, lalu Seller SKU.'],
  ],
  common: [
    ['Video terbaik', 'Video dengan omzet iklan tertinggi.'],
    ['Video boros', 'Biaya ≥ lantai spend dan ROAS di bawah ambang buruk.'],
    ['Kreator menang/rugi', 'Kreator dengan ROAS ≥ ambang bagus / biaya ≥ lantai spend dengan ROAS di bawah ambang buruk.'],
    ['Kerja tim', 'Catatan Next To-do: Selesai (dengan hasil), Tunda (dengan alasan), Naik ke Owner.'],
    ['Cek 7 hari', 'Tujuh hari sesudah to-do diselesaikan, SellerOS memeriksa apakah masalahnya membaik.'],
    ['Data tidak tersedia', 'Sumber datanya tidak ada untuk periode itu — bukan nol.'],
  ],
}

function DocPages({ report, texts, edit, onTextsChange }) {
  const s = report.snapshot || {}
  const t = cleanTexts(texts)
  const setT = (k, v) => onTextsChange?.({ ...t, [k]: v })
  const type = s.type || report.report_type
  const typeLabel = REPORT_TYPES[type]?.label || 'Report'
  const brand = s.brandName || report.name
  const pages = visiblePages(s, report.show)
  const total = pages.length
  const num = (id) => pages.findIndex(p => p.id === id) + 1
  const sub = `Report ${typeLabel} · ${s.period?.label || report.period_label || ''}`
  const prevLabel = s.prev?.label || 'periode lalu'
  const isStore = type === 'store_monthly' || type === 'store_custom'
  const isAds = type === 'ads_gmvmax'
  const camp = s.campaign
  const pnlBase = s.pnl?.rows?.[0]?.cur
  const page = (id, title, body) => pages.some(p => p.id === id) && (
    <Page key={id} n={num(id)} total={total} brand={brand} title={title} sub={sub}>{body}</Page>
  )
  if (!pages.length) return <p className="text-sm text-gray-500 text-center py-10">Semua halaman dimatikan.</p>

  return <>
    {page('ringkasan', 'Ringkasan', <>
      <div className="mb-6">
        <p className="text-2xl font-bold">{brand}</p>
        <p className="text-sm text-gray-500">Report {typeLabel} · {s.period?.label} · dibandingkan {prevLabel}</p>
        {camp && (
          <p className="text-[12px] text-gray-600 mt-1.5">
            <b>{camp.name}</b>{camp.platform ? ` · ${camp.platform === 'shopee' ? 'Shopee' : 'TikTok'}` : ''} · {camp.items} varian{camp.excluded ? ` (+${camp.excluded} dikecualikan)` : ''} · {camp.activeDays} hari aktif
            {camp.periods.length > 1 && <span className="block text-gray-500">{camp.periods.map(p => `${p.label} ${tglPendek(p.start)}–${tglPendek(p.end)}`).join(' · ')}</span>}
          </p>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2.5 mb-6">{(s.kpis || []).map(k => <Kpi key={k.key} k={k} />)}</div>
      <H3>Ringkasan</H3>
      {t.summary.trim() && !edit && <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line mb-5">{t.summary}</p>}
      <EditableText value={t.summary} edit={edit} rows={5} onChange={v => setT('summary', v)} placeholder="Ringkasan belum diisi — tulis 2–4 kalimat untuk brand." />
      <H3 className="mt-5">Hal penting</H3>
      {!edit && lines(t.insights).length > 0 && <ol className="text-sm text-gray-700 space-y-1.5 list-decimal pl-5">{lines(t.insights).map((l, i) => <li key={i}>{l}</li>)}</ol>}
      <EditableText value={t.insights} edit={edit} rows={5} onChange={v => setT('insights', v)} placeholder="Hal penting belum diisi — satu poin per baris." />
    </>)}

    {page('hasil', 'Hasil', <>
      <p className="text-xs text-gray-500 mb-3">{s.period?.label} dibandingkan {prevLabel}.</p>
      <table className="w-full text-[12.5px] mb-7">
        <thead><tr className="text-[11px] text-gray-400"><th className="text-left font-semibold py-1.5">Metrik</th><th className="text-right font-semibold">{s.period?.label}</th><th className="text-right font-semibold">{prevLabel}</th><th className="text-right font-semibold">Selisih</th></tr></thead>
        <tbody>
          {(s.kpis || []).map(k => (
            <tr key={k.key} className="border-t border-gray-100">
              <td className="py-1.5">{k.label}</td>
              <td className={`text-right tabular-nums font-semibold ${isNum(k.cur) ? '' : 'text-gray-400 font-normal text-[11px]'}`}>{fmtVal(k.cur, k.unit, { full: true })}</td>
              <td className={`text-right tabular-nums ${isNum(k.prev) ? 'text-gray-500' : 'text-gray-400 text-[11px]'}`}>{fmtVal(k.prev, k.unit, { full: true })}</td>
              <td className="text-right tabular-nums"><Delta cur={k.cur} prev={k.prev} unit={k.unit} goodDown={k.goodDown} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <H3>Laba-rugi sederhana</H3>
      <p className="text-[11px] text-gray-500 mb-2">{s.pnl?.note}{isNum(s.pnl?.marginCoverage) ? ` Cakupan margin: ${pct01(s.pnl.marginCoverage, 0)} dari omzet.` : ''}</p>
      <table className="w-full text-[12.5px]">
        <thead><tr className="text-[11px] text-gray-400"><th className="text-left font-semibold py-1.5">Uraian</th><th className="text-right font-semibold">% omzet</th><th className="text-right font-semibold">{s.period?.label}</th><th className="text-right font-semibold">{prevLabel}</th><th className="text-right font-semibold">Selisih</th></tr></thead>
        <tbody>
          {(s.pnl?.rows || []).map(r => {
            const neg = r.kind === 'cost'
            const v = (x) => (isNum(x) ? (neg ? `(${fmtRp(x)})` : fmtRp(x)) : NA)
            return (
              <tr key={r.key} className={r.kind === 'total' ? 'border-t border-gray-300 font-semibold' : 'border-t border-gray-100'}>
                <td className={`py-1.5 ${r.kind === 'total' ? '' : 'pl-2'}`}>{r.label}</td>
                <td className="text-right text-gray-400 tabular-nums">{isNum(r.cur) && isNum(pnlBase) && pnlBase > 0 ? pct01(r.cur / pnlBase) : '–'}</td>
                <td className={`text-right tabular-nums ${!isNum(r.cur) ? 'text-gray-400 font-normal text-[11px]' : neg ? 'text-red-600' : ''}`}>{v(r.cur)}</td>
                <td className={`text-right tabular-nums ${isNum(r.prev) ? 'text-gray-500' : 'text-gray-400 font-normal text-[11px]'}`}>{v(r.prev)}</td>
                <td className="text-right tabular-nums"><Delta cur={r.cur} prev={r.prev} unit="rp" goodDown={neg} /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </>)}

    {page('tren', 'Tren & sumber', <>
      <H3>{s.trend?.title}</H3>
      <p className="text-[11px] text-gray-500 mb-2">Garis tebal = {s.period?.label} · garis putus = {prevLabel}</p>
      <WeekChart weeks={s.trend?.weeks || []} />
      <table className="w-full text-[12px] mt-3 mb-7">
        <thead><tr className="text-[11px] text-gray-400"><th className="text-left font-semibold py-1">Minggu</th><th className="text-right font-semibold">{s.period?.label}</th><th className="text-right font-semibold">{prevLabel}</th>{isAds && <th className="text-right font-semibold">Biaya iklan</th>}<th className="text-right font-semibold">Selisih</th></tr></thead>
        <tbody>
          {(s.trend?.weeks || []).map(w => (
            <tr key={w.label} className="border-t border-gray-50">
              <td className="py-1.5">{w.label}</td>
              <td className="text-right tabular-nums">{fmtVal(w.cur, 'rp', { dense: true })}</td>
              <td className="text-right tabular-nums text-gray-500">{fmtVal(w.prev, 'rp', { dense: true })}</td>
              {isAds && <td className="text-right tabular-nums">{fmtVal(w.cost, 'rp', { dense: true })}</td>}
              <td className="text-right tabular-nums"><Delta cur={w.cur} prev={w.prev} unit="rp" /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <H3>{s.sources?.title}</H3>
      {!(s.sources?.rows || []).length ? <Empty text="tidak ada penjualan di periode ini." /> : <>
        <div className="flex h-3 rounded overflow-hidden bg-gray-100 mb-2">
          {s.sources.rows.map((r, i) => <div key={r.label} style={{ width: `${(r.share || 0) * 100}%`, background: ['#6366f1', '#f59e0b', '#9ca3af', '#10b981'][i % 4] }} />)}
        </div>
        <table className="w-full text-[12.5px]">
          <thead><tr className="text-[11px] text-gray-400"><th className="text-left font-semibold py-1">Sumber</th><th className="text-right font-semibold">{s.period?.label}</th><th className="text-right font-semibold">Porsi</th><th className="text-right font-semibold">Pesanan</th>{isAds && <th className="text-right font-semibold">ROAS</th>}<th className="text-right font-semibold">vs {prevLabel}</th></tr></thead>
          <tbody>
            {s.sources.rows.map((r, i) => (
              <tr key={r.label} className="border-t border-gray-50">
                <td className="py-1.5"><span className="inline-block w-2 h-2 rounded-sm mr-1.5" style={{ background: ['#6366f1', '#f59e0b', '#9ca3af', '#10b981'][i % 4] }} />{r.label}</td>
                <td className="text-right tabular-nums">{fmtRpRingkas(r.cur)}</td>
                <td className="text-right tabular-nums">{pct01(r.share)}</td>
                <td className="text-right tabular-nums">{fmtAngka(r.orders)}</td>
                {isAds && <td className="text-right tabular-nums">{fmtVal(r.roas, 'x', { dense: true })}</td>}
                <td className="text-right tabular-nums"><Delta cur={r.cur} prev={r.prev} unit="rp" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </>}
    </>)}

    {page('produk', 'Produk', <>
      {!(s.products?.top || []).length ? <Empty text="tidak ada penjualan produk di periode ini." /> : <>
        <p className="text-[11px] text-gray-500 mb-2">
          {fmtAngka(s.products.count)} produk terjual.
          {isNum(s.products.top20Share) && ` 20% produk teratas menyumbang ${pct01(s.products.top20Share, 0)} GMV.`}
          {s.products.abc && ` Kelas A ${s.products.abc.A} · B ${s.products.abc.B} · C ${s.products.abc.C}.`}
        </p>
        <H3>{s.products.top.length} produk teratas</H3>
        <ProductTable rows={s.products.top} prevLabel={prevLabel} />
        <Dash />
      </>}
      {isStore && <>
        <H3 className="mt-4">Kuadran traffic × konversi</H3>
        <p className="text-[10.5px] text-gray-500 mb-1.5">HT/LT = traffic tinggi/rendah · HC/LC = konversi tinggi/rendah. Nama = produk ber-GMV terbesar di kuadran itu.</p>
        {!s.products?.quadrant ? <Empty text="data Kuadran untuk bulan ini belum di-import." /> : (
          <div className="grid grid-cols-2 gap-2.5">
            {[3, 1, 4, 2].map(q => {
              const g = s.products.quadrant.groups.find(x => x.q === q) || { count: 0, gmv: 0, top: [] }
              const cfg = QUADRANT_CONFIG[q]
              return (
                <div key={q} className="rounded-lg border px-3 py-2" style={{ borderColor: `${cfg.color}40`, background: cfg.fill, breakInside: 'avoid' }} title={cfg.desc}>
                  <p className="text-[10px] font-bold tracking-wide truncate" style={{ color: cfg.color }}>Q{q} · {cfg.short} · {cfg.axis}</p>
                  <p className="text-[13px] font-semibold tabular-nums">{g.count} produk <span className="text-[11px] font-normal text-gray-500">· {fmtRpRingkas(g.gmv)}</span></p>
                  <p className="text-[10.5px] text-gray-600 truncate">{g.top.length ? g.top.map(x => x.name).join(' · ') : '—'}</p>
                </div>
              )
            })}
          </div>
        )}
      </>}
    </>)}

    {page('iklan', 'Iklan', !s.ads ? <Empty text="tidak ada data GMV Max di periode ini." /> : <>
      {!isAds && s.ads.totals && (
        <div className="grid grid-cols-4 gap-2.5 mb-5">
          <Kpi k={{ label: 'Biaya iklan GMV Max', unit: 'rp', cur: s.ads.totals.cost }} />
          <Kpi k={{ label: 'Omzet iklan', unit: 'rp', cur: s.ads.totals.revenue }} />
          <Kpi k={{ label: 'ROAS', unit: 'x', cur: s.ads.totals.roas }} />
          <Kpi k={{ label: 'Video beriklan', unit: 'num', cur: s.ads.videoCount }} />
        </div>
      )}
      <p className="text-[11px] text-gray-500 mb-3">Ambang: ROAS bagus ≥ {koma(s.ads.thresholds.roasGood)}x · buruk &lt; {koma(s.ads.thresholds.roasBad)}x · lantai spend {fmtRpRingkas(s.ads.thresholds.spendFloor)}.</p>
      <H3>Video terbaik</H3>
      {s.ads.best.length ? <VideoTable rows={s.ads.best} /> : <p className="text-xs text-gray-400">Belum ada video beromzet.</p>}
      <H3 className="mt-5">Video boros (biaya besar, ROAS rendah)</H3>
      {s.ads.worst.length ? <VideoTable rows={s.ads.worst} /> : <p className="text-xs text-gray-400">Tidak ada video boros di periode ini.</p>}
      <div className="grid grid-cols-2 gap-5 mt-5">
        <div><H3>Kreator menang</H3><CreatorList rows={s.ads.winners} empty="Belum ada kreator dengan ROAS di atas ambang bagus." tone="text-emerald-700" /></div>
        <div><H3>Kreator rugi</H3><CreatorList rows={s.ads.losers} empty="Tidak ada kreator boros." tone="text-red-600" /></div>
      </div>
      <H3 className="mt-6">Tindakan optimasi ({fmtAngka(s.ads.actions.count)})</H3>
      {!s.ads.actions.count ? <p className="text-xs text-gray-400">Tidak ada tindakan tercatat di Log Optimasi pada periode ini.</p> : <>
        <p className="text-[11px] text-gray-500 mb-1.5">{s.ads.actions.byTag.map(x => `${tagLabel(x.tag)} ${x.n}`).join(' · ')}</p>
        <table className="w-full table-fixed text-[11px]">
          <colgroup><col style={{ width: '12%' }} /><col style={{ width: '14%' }} /><col style={{ width: '74%' }} /></colgroup>
          <tbody>
            {s.ads.actions.recent.slice(0, ACTIONS_SHOWN).map((a, i) => (
              <tr key={i} className="border-t border-gray-100 align-top" style={{ breakInside: 'avoid' }}>
                <td className="py-1 tabular-nums text-gray-500">{tglPendek(a.date)}</td>
                <td className="py-1 font-medium truncate pr-1">{tagLabel(a.tag)}</td>
                <td className="py-1 text-gray-700 truncate" title={[a.title, a.body].filter(Boolean).join(' — ')}>{[a.title, a.body].filter(Boolean).join(' — ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {s.ads.actions.count > Math.min(ACTIONS_SHOWN, s.ads.actions.recent.length) && (
          <p className="text-[10.5px] text-gray-400 mt-1">Menampilkan {Math.min(ACTIONS_SHOWN, s.ads.actions.recent.length)} tindakan terbaru dari {fmtAngka(s.ads.actions.count)}.</p>
        )}
      </>}
    </>)}

    {page('tim', 'Kerja tim', !s.team?.total ? <Empty text="tidak ada catatan Next To-do di periode ini." /> : <>
      <p className="text-[11px] text-gray-500 mb-3">Tindakan tim atas to-do SellerOS (iklan, campaign, produk) di periode ini.</p>
      <div className="grid grid-cols-4 gap-2.5 mb-5">
        <Kpi k={{ label: 'Catatan kerja', unit: 'num', cur: s.team.total }} />
        <Kpi k={{ label: 'Selesai', unit: 'num', cur: s.team.selesai }} />
        <Kpi k={{ label: 'Ditunda', unit: 'num', cur: s.team.tunda }} />
        <Kpi k={{ label: 'Naik ke Owner', unit: 'num', cur: s.team.naik }} />
      </div>
      <div className="grid grid-cols-2 gap-5 mb-5">
        <div>
          <H3>Per kategori</H3>
          {Object.entries(s.team.kategori).map(([k, v]) => (
            <div key={k} className="flex justify-between text-[12px] py-1 border-t border-gray-50"><span>{TAB_LABEL[k] || k}</span><span className="tabular-nums">{v.selesai} selesai · {v.tunda} tunda{v.naik ? ` · ${v.naik} naik` : ''}</span></div>
          ))}
        </div>
        <div>
          <H3>Cek 7 hari</H3>
          {[['Membaik', s.team.cek?.membaik], ['Belum membaik', s.team.cek?.belum], ['Menunggu data', s.team.cek?.menunggu], ['Tak terukur', s.team.cek?.takTerukur]].map(([l, n]) => (
            <div key={l} className="flex justify-between text-[12px] py-1 border-t border-gray-50"><span>{l}</span><span className="tabular-nums">{fmtAngka(n ?? 0)}</span></div>
          ))}
        </div>
      </div>
      <H3>Per orang</H3>
      <table className="w-full text-[12px] mb-5">
        <thead><tr className="text-[11px] text-gray-400"><th className="text-left font-semibold py-1">PIC</th><th className="text-right font-semibold">Selesai</th><th className="text-right font-semibold">Tunda</th><th className="text-right font-semibold">Naik</th></tr></thead>
        <tbody>{s.team.people.map(p => (
          <tr key={p.nama} className="border-t border-gray-50"><td className="py-1">{p.nama}</td><td className="text-right tabular-nums">{p.selesai}</td><td className="text-right tabular-nums">{p.tunda}</td><td className="text-right tabular-nums">{p.naik}</td></tr>
        ))}</tbody>
      </table>
      <H3>Catatan terbaru</H3>
      <table className="w-full table-fixed text-[11px]">
        <colgroup><col style={{ width: '11%' }} /><col style={{ width: '15%' }} /><col style={{ width: '50%' }} /><col style={{ width: '24%' }} /></colgroup>
        <tbody>{s.team.recent.map((r, i) => (
          <tr key={i} className="border-t border-gray-100 align-top" style={{ breakInside: 'avoid' }}>
            <td className="py-1 tabular-nums text-gray-500">{tglPendek(r.date)}</td>
            <td className="py-1 font-medium">{ACTION_LABEL[r.action] || r.action}</td>
            <td className="py-1 pr-2 text-gray-700"><span className="text-gray-400">{TAB_LABEL[r.tab] || r.tab} · </span>{r.title || '—'}</td>
            <td className="py-1 text-gray-600">{r.detail}{r.nama ? <span className="block text-gray-400">{r.nama}</span> : null}</td>
          </tr>
        ))}</tbody>
      </table>
    </>)}

    {page('rencana', 'Rencana & catatan', <>
      <H3>Rencana periode berikutnya</H3>
      {!edit && lines(t.plan).length > 0 && <ol className="text-sm text-gray-700 space-y-1.5 list-decimal pl-5 mb-2">{lines(t.plan).map((l, i) => <li key={i}>{l}</li>)}</ol>}
      <EditableText value={t.plan} edit={edit} rows={6} onChange={v => setT('plan', v)} placeholder="Rencana belum diisi — satu rencana per baris." />
      <H3 className="mt-6">Catatan</H3>
      {!edit && t.notes.trim() && <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">{t.notes}</p>}
      <EditableText value={t.notes} edit={edit} rows={4} onChange={v => setT('notes', v)} placeholder="Catatan tambahan (opsional)." />
      <H3 className="mt-8">Sumber data</H3>
      <table className="w-full text-[12px]">
        <tbody>{(s.dataSources || []).map(d => (
          <tr key={d.label} className="border-t border-gray-50"><td className="py-1.5 font-medium w-40 align-top">{d.label}</td><td className="text-gray-600">{d.detail}</td></tr>
        ))}</tbody>
      </table>
      {(s.warnings || []).length > 0 && <div className="mt-4 text-[11.5px] text-amber-700 space-y-1">{s.warnings.map(w => <p key={w}>• {w}</p>)}</div>}
      <p className="text-[10.5px] text-gray-400 mt-6">
        Angka dibekukan {s.builtAt ? new Date(s.builtAt).toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' }) : '—'}
        {report.created_by_name ? ` · disusun ${report.created_by_name}` : ''}
        {report.finalized_at ? ` · dikunci ${tgl(report.finalized_at)}` : ''}.
      </p>
    </>)}

    {page('lampProduk', 'Lampiran A · Semua produk', !(s.appendix?.products || []).length ? <Empty text="tidak ada produk di periode ini." /> : <>
      {s.appendix.productsTotal > s.appendix.products.length && <p className="text-[11px] text-gray-500 mb-2">{s.appendix.products.length} dari {fmtAngka(s.appendix.productsTotal)} produk (teratas menurut GMV).</p>}
      <ProductTable rows={s.appendix.products} prevLabel={prevLabel} full />
      <Dash />
    </>)}

    {page('lampVideo', 'Lampiran B · Semua video', <>
      <p className="text-[11px] text-gray-500 mb-2">{(s.appendix?.videos || []).length} video beriklan, urut omzet.</p>
      <VideoTable rows={s.appendix?.videos || []} full />
    </>)}

    {page('lampDefinisi', 'Lampiran C · Definisi', (
      <table className="w-full text-[12px]">
        <tbody>
          {[...(DEFINITIONS[type === 'store_custom' ? 'store_monthly' : type] || []), ...DEFINITIONS.common].map(([k, d]) => (
            <tr key={k} className="border-t border-gray-50 align-top"><td className="py-1.5 pr-4 font-medium w-48">{k}</td><td className="text-gray-600">{d}</td></tr>
          ))}
        </tbody>
      </table>
    ))}
  </>
}

/**
 * report: { name, report_type, period_label, snapshot, show, created_by_name, finalized_at }
 * texts : teks tim (boleh beda dari report.texts saat sedang diedit)
 */
export default function ReportDocument({ report, texts, edit = false, onTextsChange }) {
  return (
    <>
      <div className="doc-root min-w-0 overflow-x-auto pb-4">
        <DocPages report={report} texts={texts} edit={edit} onTextsChange={onTextsChange} />
      </div>
      {/* Salinan untuk dicetak — tersembunyi di layar (lihat index.css). */}
      {createPortal(
        <div className="report-print-root" aria-hidden="true">
          <DocPages report={report} texts={texts} edit={false} />
        </div>,
        document.body,
      )}
    </>
  )
}
