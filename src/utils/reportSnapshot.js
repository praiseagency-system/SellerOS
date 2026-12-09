// Penyusun SNAPSHOT Report (murni — tanpa Supabase/DOM). Meniru aturan Report
// Generator Pikat (src/lib/reports/types.ts & aggregator.ts):
//
//   • Semua angka dihitung SEKALI saat report dibuat lalu disimpan sebagai JSON
//     (kolom reports.snapshot, migrasi 0072). Report lama tidak berubah walau
//     data sumbernya berubah.
//   • `null` = DATA TIDAK TERSEDIA, bukan nol. Dokumen menampilkannya sebagai
//     "Data tidak tersedia" — tak ada angka karangan.
//
// Dua jenis (fase 1):
//   store_monthly  Bulanan Toko — omnichannel Shopee + TikTok dari Performa Toko,
//                  dibanding bulan sebelumnya.
//   ads_gmvmax     Iklan GMV Max — rentang bebas, dibanding rentang sama panjang
//                  tepat sebelumnya.
//
// Perhitungan memakai ulang modul yang sudah ada (computeStore,
// productCancelRates, rollup GMV Max, productSummary, rekapPic) supaya angka di
// report = angka di halaman asalnya.
import { computeStore, marketplaceOf, productCancelRates } from './storeAnalytics'
import { rollupVideos, rollupCreators, rollupProducts, rollupChannels, CHANNELS, CHANNEL_LABEL } from './gmvmaxRollup'
import { DEFAULT_THRESHOLDS } from './gmvmaxClassify'
import { productSummary, productVariations } from './product'
import { rekapPic } from './nextTodoRekap'
import { hariWib } from './nextTodoCheck'
import { labelHasil, labelAlasan } from './nextTodo'
import { monitorCampaign, aggregateLines } from './campaignMonitor'
import { campaignPeriods, periodSpan, activeDays, periodLabel } from './campaignPeriods'

export const SNAPSHOT_VERSION = 1
export const REPORT_TYPES = {
  store_monthly: { label: 'Bulanan Toko', helper: 'Performa toko omnichannel (Shopee + TikTok) satu bulan, dibanding bulan sebelumnya.' },
  store_custom: { label: 'Toko · Periode bebas', helper: 'Performa toko omnichannel untuk rentang tanggal bebas, dibanding rentang sama panjang sebelumnya.' },
  ads_gmvmax: { label: 'Iklan GMV Max', helper: 'Performa iklan GMV Max untuk rentang tanggal bebas, dibanding rentang sama panjang sebelumnya.' },
  campaign: { label: 'Campaign', helper: 'Hasil aktual satu campaign (SKU yang ikut, di periode efektifnya), dibanding hari yang sama banyaknya sebelum campaign.' },
}
// Batas baris tabel lampiran (ukuran snapshot; RPC menolak > 4 MB).
export const APPENDIX_MAX = 500
const TOP_N = 10
const LIST_N = 5

// ── Tanggal ──────────────────────────────────────────────────────────────────
const MONTHS_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const DAY = 86400000

export const localDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export const monthKeyOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
export const monthLabel = (ym) => { const [y, m] = String(ym).split('-'); return MONTHS_ID[+m - 1] ? `${MONTHS_ID[+m - 1]} ${y}` : String(ym) }
export function prevMonth(ym) {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 2, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
export function monthRange(ym) {
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { start: `${ym}-01`, end: `${ym}-${String(last).padStart(2, '0')}` }
}
export const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY)
/** Rentang sama panjang tepat sebelum [start, end] (inklusif). */
export function prevRange(start, end) {
  const len = daysBetween(start, end) + 1
  return { start: addDays(start, -len), end: addDays(start, -1) }
}
const dShort = (iso) => { const [, m, d] = iso.split('-'); return `${+d} ${MONTHS_SHORT[+m - 1]}` }
/** "1–31 Okt 2026" · "25 Sep – 3 Okt 2026" · "28 Des 2025 – 3 Jan 2026". */
export function rangeLabel(start, end) {
  const [ys, ms] = start.split('-'), [ye, me] = end.split('-')
  if (start === end) return `${dShort(start)} ${ye}`
  if (ys === ye && ms === me) return `${+start.slice(8)}–${dShort(end)} ${ye}`
  if (ys === ye) return `${dShort(start)} – ${dShort(end)} ${ye}`
  return `${dShort(start)} ${ys} – ${dShort(end)} ${ye}`
}

// ── Angka ────────────────────────────────────────────────────────────────────
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
const sum = (arr, f) => arr.reduce((s, x) => s + (f(x) || 0), 0)
const div = (a, b) => (num(a) !== null && num(b) !== null && b !== 0 ? a / b : null)
// Potong per KARAKTER UTUH (code point), bukan per unit UTF-16: memotong emoji
// di tengah meninggalkan surrogate tanpa pasangan → JSON yang dikirim ke
// PostgREST tidak valid ("Empty or invalid json", PGRST102). Surrogate yatim
// yang sudah ada di data sumber ikut dibuang.
export function trimText(s, n) {
  const t = String(s ?? '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').trim()
  const cp = Array.from(t)
  return cp.length > n ? `${cp.slice(0, n - 1).join('')}…` : t
}

// ── Margin dari Kalkulator (calc_products) ───────────────────────────────────
// Toko: baris pesanan dicocokkan ke varian Kalkulator lewat TikTok SKU ID
// (variationId ↔ l.kid) lalu Seller SKU (sku ↔ l.k) — urutan yang sama dengan
// CampaignPanel. Margin = marginNoAd varian (persen dari harga jual, sebelum
// iklan) dikalikan omzet baris itu. Bukan laba final: estimasi.
export function skuMarginIndex(calcProducts = []) {
  const byKid = new Map(), bySku = new Map()
  for (const p of calcProducts || []) {
    for (const v of productVariations(p)) {
      const m = num(v.calc?.marginNoAd)
      if (m === null) continue
      const kid = String(v.variationId || '').toLowerCase().trim()
      const sku = String(v.sku || '').toLowerCase().trim()
      if (kid && !byKid.has(kid)) byKid.set(kid, m)
      if (sku && !bySku.has(sku)) bySku.set(sku, m)
    }
  }
  return { byKid, bySku, size: byKid.size + bySku.size }
}

/** → { est, covered, gmv, coverage } · est null bila tak satu pun baris cocok. */
export function storeMarginEstimate(validLines, index) {
  let est = 0, covered = 0, gmv = 0
  for (const l of validLines) {
    gmv += l.r || 0
    const kid = String(l.kid || '').toLowerCase().trim()
    const sku = String(l.k || '').toLowerCase().trim()
    const m = (kid ? index.byKid.get(kid) : undefined) ?? (sku ? index.bySku.get(sku) : undefined)
    if (m === undefined || m === null) continue
    covered += l.r || 0
    est += (l.r || 0) * m / 100
  }
  return { est: covered > 0 ? est : null, covered, gmv, coverage: gmv > 0 ? covered / gmv : null }
}

// Iklan: produk GMV Max (product_id) ↔ produk Kalkulator (kode_produk /
// catalog.productCode) — peta yang sama dengan nama produk di GmvMaxContext.
export function productMarginIndex(calcProducts = []) {
  const map = new Map()
  for (const p of calcProducts || []) {
    const code = String(p.kode_produk || p.catalog?.productCode || '').trim()
    if (!code || map.has(code)) continue
    const m = num(productSummary(p).marginAvg)
    if (m !== null) map.set(code, m)
  }
  return map
}

// ── Next To-do → Kerja tim ───────────────────────────────────────────────────
// todo_log.user_name memakai EMAIL sebagai cadangan (todo_act 0070) — padahal
// snapshot bisa dibuka brand lewat link publik. Nama berbentuk email diganti
// "Anggota tim N" (N tetap per user_id) sebelum masuk snapshot.
export function maskEmailNames(logs = []) {
  const alias = new Map()
  return logs.map(l => {
    if (!String(l.user_name || '').includes('@')) return l
    const id = l.user_id || l.user_name
    if (!alias.has(id)) alias.set(id, `Anggota tim ${alias.size + 1}`)
    return { ...l, user_name: alias.get(id) }
  })
}

export function teamSection(logs = [], start, end) {
  const inPeriod = maskEmailNames((logs || []).filter(l => { const d = hariWib(l.created_at); return d >= start && d <= end }))
  if (!inPeriod.length) return { total: 0, selesai: 0, tunda: 0, naik: 0, kategori: {}, hasil: {}, cek: null, people: [], recent: [] }
  const people = rekapPic(inPeriod, [], new Map(), '')
  const tot = (k) => sum(people, p => p[k])
  const kategori = {}
  for (const p of people) {
    for (const [k, v] of Object.entries(p.kategori)) {
      kategori[k] ??= { selesai: 0, tunda: 0, naik: 0 }
      kategori[k].selesai += v.selesai; kategori[k].tunda += v.tunda; kategori[k].naik += v.naik
    }
  }
  const hasil = {}
  for (const p of people) for (const [k, v] of Object.entries(p.hasil)) hasil[k] = (hasil[k] || 0) + v
  const cek = { membaik: tot2(people, 'membaik'), belum: tot2(people, 'belum'), menunggu: tot2(people, 'menunggu'), takTerukur: tot2(people, 'takTerukur') }
  const recent = [...inPeriod]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, 15)
    .map(l => ({
      date: hariWib(l.created_at), nama: l.user_name || 'Tanpa nama', action: l.action, tab: l.tab || '',
      title: trimText(l.title, 140),
      detail: l.action === 'selesai' ? labelHasil(l.detail) : labelAlasan(l.detail),
      check: l.check_result || '',
    }))
  return {
    total: inPeriod.length, selesai: tot('selesai'), tunda: tot('tunda'), naik: tot('naik'),
    kategori, hasil, cek,
    people: people.map(p => ({ nama: p.nama, selesai: p.selesai, tunda: p.tunda, naik: p.naik })),
    recent,
  }
}
const tot2 = (people, k) => sum(people, p => p.cek[k])

// ── GMV Max → bagian Iklan ───────────────────────────────────────────────────
const videoRow = (v) => ({
  videoId: v.videoId, title: trimText(v.title, 120), account: v.account || null,
  revenue: v.lifetime.revenue, cost: v.lifetime.cost, orders: v.lifetime.orders, roas: num(v.lifetime.roas),
})
const creatorRow = (c) => ({ account: c.account || null, videoCount: c.videoCount, revenue: c.revenue, cost: c.cost, orders: c.orders, roas: num(c.roas) })

export function adsSection({ rows = [], thresholds = DEFAULT_THRESHOLDS, actionLog = [], start, end }) {
  const th = { ...DEFAULT_THRESHOLDS, ...(thresholds || {}) }
  const videos = rollupVideos(rows, th).filter(v => v.lifetime.cost > 0 || v.lifetime.revenue > 0)
  const creators = rollupCreators(rows, th).filter(c => c.cost > 0 || c.revenue > 0)
  const bad = (x) => x.roas === null || x.roas < th.roasBad
  const best = [...videos].filter(v => v.lifetime.revenue > 0).sort((a, b) => b.lifetime.revenue - a.lifetime.revenue).slice(0, LIST_N).map(videoRow)
  const worst = videos.map(videoRow).filter(v => v.cost >= th.spendFloor && bad(v)).sort((a, b) => b.cost - a.cost).slice(0, LIST_N)
  const winners = creators.filter(c => !c.isStore && num(c.roas) !== null && c.roas >= th.roasGood).slice(0, LIST_N).map(creatorRow)
  const losers = creators.map(creatorRow).filter(c => c.account && c.cost >= th.spendFloor && bad(c)).sort((a, b) => b.cost - a.cost).slice(0, LIST_N)

  const actions = (actionLog || []).filter(a => {
    const d = a.snapshot_date || (a.created_at ? hariWib(a.created_at) : '')
    return d && d >= start && d <= end
  })
  const byTag = {}
  for (const a of actions) { const k = a.action_tag || 'lainnya'; byTag[k] = (byTag[k] || 0) + 1 }
  return {
    thresholds: { roasGood: th.roasGood, roasBad: th.roasBad, spendFloor: th.spendFloor },
    videoCount: videos.filter(v => v.lifetime.cost > 0).length,
    best, worst, winners, losers,
    actions: {
      count: actions.length,
      byTag: Object.entries(byTag).map(([tag, n]) => ({ tag, n })).sort((a, b) => b.n - a.n),
      recent: [...actions]
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .slice(0, 10)
        .map(a => ({
          date: a.snapshot_date || hariWib(a.created_at), tag: a.action_tag || 'lainnya',
          title: trimText(a.video_title, 80), account: a.tiktok_account || null,
          body: trimText(a.body, 160), roas: num(a.roas),
        })),
    },
    appendixVideos: videos.sort((a, b) => b.lifetime.revenue - a.lifetime.revenue).slice(0, APPENDIX_MAX).map(videoRow),
  }
}

// Agregat GMV Max sederhana (biaya/omzet/pesanan) dari baris creatives.
function adsTotals(rows) {
  const cost = sum(rows, r => r.cost), revenue = sum(rows, r => r.grossRevenue), orders = sum(rows, r => r.skuOrders)
  return { cost, revenue, orders, roas: div(revenue, cost), cpo: div(cost, orders) }
}

// Bucket 7 hari dari `start` (Mg 1 = start..start+6), sampai `end`.
function weekBuckets(start, end) {
  const out = []
  for (let s = start, i = 0; s <= end; s = addDays(s, 7), i++) {
    const e = addDays(s, 6) > end ? end : addDays(s, 6)
    out.push({ i, start: s, end: e })
  }
  return out
}
const inDays = (rows, a, b) => rows.filter(r => r.snapshotDate && r.snapshotDate >= a && r.snapshotDate <= b)

// ── Bulanan Toko ─────────────────────────────────────────────────────────────
/**
 * @param o.brandName    nama workspace (dibekukan ke snapshot)
 * @param o.month        'YYYY-MM'
 * @param o.lines        SEMUA baris Performa Toko (difilter di sini)
 * @param o.calcProducts produk Kalkulator (margin); [] = tanpa estimasi margin
 * @param o.adsDays      ringkasan harian GMV Max [{ date, cost, revenue, orders }] — [] = tanpa biaya iklan
 * @param o.adsRows      baris creatives GMV Max bulan ini (bagian Iklan); null = dilewati
 * @param o.thresholds   ambang GMV Max
 * @param o.actionLog    gmvmax_action_log
 * @param o.quadrant     hasil buildRangeView bulan ini (Kuadran) atau null
 * @param o.todoLogs     todo_log (Next To-do)
 */
export function buildStoreMonthlySnapshot(o) {
  const pm = prevMonth(o.month)
  return buildStoreSnapshot({
    ...o, type: 'store_monthly', weekly: 'month',
    cur: { ...monthRange(o.month), label: monthLabel(o.month) },
    prv: { ...monthRange(pm), label: monthLabel(pm) },
    inCur: (l) => monthKeyOf(l.t) === o.month,
    inPrev: (l) => monthKeyOf(l.t) === pm,
  })
}

/**
 * Toko periode bebas (fase 2): [o.start, o.end] (YYYY-MM-DD, hari lokal,
 * inklusif), dibanding rentang sama panjang tepat sebelumnya. Tren = blok 7 hari.
 * Parameter lain sama dengan buildStoreMonthlySnapshot.
 */
export function buildStoreCustomSnapshot(o) {
  const pr = prevRange(o.start, o.end)
  const within = (r) => (l) => { const d = localDay(l.t); return d >= r.start && d <= r.end }
  return buildStoreSnapshot({
    ...o, type: 'store_custom', weekly: 'buckets',
    cur: { start: o.start, end: o.end, label: rangeLabel(o.start, o.end) },
    prv: { ...pr, label: rangeLabel(pr.start, pr.end) },
    inCur: within({ start: o.start, end: o.end }),
    inPrev: within(pr),
  })
}

function buildStoreSnapshot(o) {
  const { brandName = '', builtAt = new Date().toISOString(), cur, prv } = o
  const all = o.lines || []
  const curLines = all.filter(o.inCur)
  const prevLines = all.filter(o.inPrev)
  const hasPrev = prevLines.some(l => l.ok)
  const s = computeStore(curLines)
  const p = hasPrev ? computeStore(prevLines) : null
  const warnings = []
  if (!curLines.some(l => l.ok)) warnings.push(`Belum ada pesanan sah di Performa Toko untuk ${cur.label}.`)
  if (!hasPrev) warnings.push(`Belum ada data Performa Toko ${prv.label} — kolom pembanding tidak tersedia.`)

  const kpis = [
    { key: 'gmv', label: 'GMV', unit: 'rp', cur: s.overview.gmv, prev: p?.overview.gmv ?? null },
    { key: 'orders', label: 'Pesanan', unit: 'num', cur: s.overview.orders, prev: p?.overview.orders ?? null },
    { key: 'aov', label: 'Nilai pesanan rata-rata (AOV)', unit: 'rp', cur: s.overview.orders ? s.overview.aov : null, prev: p && p.overview.orders ? p.overview.aov : null },
    { key: 'cancel', label: 'Tingkat pembatalan', unit: 'pct', goodDown: true, cur: curLines.length ? s.overview.cancelRate : null, prev: p ? p.overview.cancelRate : null },
    { key: 'units', label: 'Unit terjual', unit: 'num', cur: s.overview.units, prev: p?.overview.units ?? null },
    { key: 'buyers', label: 'Pembeli', unit: 'num', cur: s.overview.buyers || null, prev: p ? (p.overview.buyers || null) : null },
  ]

  // ── Laba-rugi sederhana ──
  const idx = skuMarginIndex(o.calcProducts)
  const mCur = idx.size ? storeMarginEstimate(curLines.filter(l => l.ok), idx) : null
  const mPrev = idx.size && hasPrev ? storeMarginEstimate(prevLines.filter(l => l.ok), idx) : null
  const adsIn = (r) => (o.adsDays || []).filter(d => d.date >= r.start && d.date <= r.end)
  const adCur = adsIn(cur), adPrev = adsIn(prv)
  const adCostCur = adCur.length ? sum(adCur, d => d.cost) : null
  const adCostPrev = adPrev.length ? sum(adPrev, d => d.cost) : null
  const daysInRange = daysBetween(cur.start, cur.end) + 1
  if (adCur.length && adCur.length < daysInRange) warnings.push(`Data GMV Max ${cur.label} hanya ${adCur.length} dari ${daysInRange} hari — biaya iklan bisa lebih kecil dari sebenarnya.`)
  if (!idx.size) warnings.push('Produk Kalkulator belum ada / belum berharga — estimasi margin tidak tersedia.')
  else if (mCur && mCur.coverage !== null && mCur.coverage < 0.5) warnings.push(`Estimasi margin hanya mencakup ${Math.round(mCur.coverage * 100)}% GMV (SKU lain belum ada di Kalkulator).`)
  const lab = (m, ad) => (m?.est != null && ad !== null ? m.est - ad : null)
  const pnl = {
    rows: [
      { key: 'gmv', label: 'GMV toko (semua marketplace)', kind: 'line', cur: s.overview.gmv, prev: p?.overview.gmv ?? null },
      { key: 'margin', label: 'Estimasi margin kotor (sebelum iklan)', kind: 'line', cur: mCur?.est ?? null, prev: mPrev?.est ?? null },
      { key: 'ads', label: 'Biaya iklan GMV Max', kind: 'cost', cur: adCostCur, prev: adCostPrev },
      { key: 'profit', label: 'Estimasi laba setelah iklan', kind: 'total', cur: lab(mCur, adCostCur), prev: lab(mPrev, adCostPrev) },
    ],
    marginCoverage: mCur?.coverage ?? null,
    note: 'Margin = margin bersih sebelum iklan dari Kalkulator × omzet SKU yang cocok. Estimasi, bukan laporan keuangan.',
  }

  // ── Tren mingguan & sumber ──
  const wk = (st, w) => st?.weekly.find(x => x.week === w) || null
  const sumIn = (lines, a, b) => sum(lines.filter(l => { if (!l.ok) return false; const d = localDay(l.t); return d >= a && d <= b }), l => l.r)
  const pb = weekBuckets(prv.start, prv.end)
  const trend = o.weekly === 'month'
    ? {
      title: 'GMV per minggu', unit: 'rp',
      weeks: [1, 2, 3, 4].map(w => ({ label: w === 4 ? 'Mg 4 (22–akhir)' : `Mg ${w} (${(w - 1) * 7 + 1}–${w * 7})`, cur: wk(s, w)?.gmv ?? (curLines.length ? 0 : null), prev: p ? (wk(p, w)?.gmv ?? 0) : null })),
    }
    : {
      title: 'GMV per 7 hari', unit: 'rp',
      weeks: weekBuckets(cur.start, cur.end).map((w, i) => ({
        label: `Mg ${i + 1} (${rangeLabel(w.start, w.end).replace(/ \d{4}$/, '')})`,
        cur: curLines.length ? sumIn(curLines, w.start, w.end) : null,
        prev: p && pb[i] ? sumIn(prevLines, pb[i].start, pb[i].end) : null,
      })),
    }
  const mpPrev = new Map((p?.marketplaces || []).map(m => [m.name, m]))
  const sources = {
    title: 'Sumber penjualan per marketplace',
    rows: s.marketplaces.map(m => ({
      label: m.name, cur: m.gmv, prev: p ? (mpPrev.get(m.name)?.gmv ?? 0) : null,
      orders: m.orders, prevOrders: p ? (mpPrev.get(m.name)?.orders ?? 0) : null,
      share: m.share / 100, aov: m.aov,
    })),
  }
  for (const [name, m] of mpPrev) {
    if (!sources.rows.some(r => r.label === name)) sources.rows.push({ label: name, cur: 0, prev: m.gmv, orders: 0, prevOrders: m.orders, share: 0, aov: null })
  }

  // ── Produk ──
  const cancel = new Map(productCancelRates(curLines).map(c => [c.name, c]))
  const prevProd = new Map((p?.products || []).map(x => [x.name, x]))
  const mpOf = new Map()
  for (const l of curLines) { if (!mpOf.has(l.p)) mpOf.set(l.p, new Set()); mpOf.get(l.p).add(marketplaceOf(l)) }
  const prodRow = (x) => ({
    name: trimText(x.name, 160), gmv: x.gmv, prevGmv: p ? (prevProd.get(x.name)?.gmv ?? 0) : null,
    units: x.units, orders: x.orders, share: x.share / 100, abc: x.abc,
    cancelRate: cancel.has(x.name) ? cancel.get(x.name).rate : null,
    marketplaces: [...(mpOf.get(x.name) || [])].sort(),
  })
  const products = {
    count: s.products.length,
    top: s.products.slice(0, TOP_N).map(prodRow),
    top20Share: s.products.length ? s.top20Share / 100 : null,
    abc: { A: s.products.filter(x => x.abc === 'A').length, B: s.products.filter(x => x.abc === 'B').length, C: s.products.filter(x => x.abc === 'C').length },
    quadrant: quadrantSection(o.quadrant),
  }
  if (!products.quadrant) warnings.push(`Data Kuadran ${cur.label} belum di-import — ringkasan kuadran tidak tersedia.`)

  // ── Iklan (GMV Max bulan yang sama) ──
  const ads = o.adsRows && o.adsRows.length
    ? { ...adsSection({ rows: o.adsRows, thresholds: o.thresholds, actionLog: o.actionLog, start: cur.start, end: cur.end }), totals: adsTotals(o.adsRows) }
    : null

  const sourcesUsed = [...new Set(curLines.map(l => marketplaceOf(l)))].sort()
  return {
    version: SNAPSHOT_VERSION, type: o.type, brandName, builtAt,
    period: cur,
    prev: { ...prv, available: hasPrev },
    kpis, pnl, trend, sources, products,
    ads: ads ? { ...ads, appendixVideos: undefined } : null,
    team: teamSection(o.todoLogs, cur.start, cur.end),
    appendix: {
      products: s.products.slice(0, APPENDIX_MAX).map(prodRow),
      productsTotal: s.products.length,
      videos: ads?.appendixVideos ?? null,
    },
    dataSources: [
      { label: 'Performa Toko', detail: `${curLines.length.toLocaleString('id-ID')} baris pesanan ${cur.label}${sourcesUsed.length ? ` (${sourcesUsed.join(', ')})` : ''}.` },
      { label: 'GMV Max', detail: adCur.length ? `${adCur.length} hari snapshot (biaya iklan & bagian Iklan).` : 'Tidak ada snapshot di periode ini.' },
      { label: 'Kalkulator', detail: mCur?.coverage != null ? `Margin cocok untuk ${Math.round(mCur.coverage * 100)}% GMV.` : 'Tidak dipakai (tak ada SKU yang cocok).' },
      { label: 'Kuadran', detail: products.quadrant ? `${products.quadrant.total} produk (${(o.quadrant?.platforms || []).join(', ') || '—'}).` : 'Belum di-import untuk periode ini.' },
      { label: 'Next To-do', detail: 'Catatan kerja tim (Selesai/Tunda/Naik) di periode ini.' },
    ],
    warnings,
  }
}

// Ringkasan Kuadran dari buildRangeView: jumlah & GMV per kuadran + 3 teratas.
export function quadrantSection(view) {
  const rows = (view?.products || []).filter(r => r.quadrant)
  if (!rows.length) return null
  const out = { total: rows.length, groups: [] }
  for (const q of [1, 2, 3, 4]) {
    const g = rows.filter(r => r.quadrant === q).sort((a, b) => (b.gmv || 0) - (a.gmv || 0))
    out.groups.push({
      q, count: g.length, gmv: sum(g, r => r.gmv),
      top: g.slice(0, 3).map(r => ({ name: trimText(r.shortName || r.nama_produk, 80), gmv: num(r.gmv), conversion: num(r.conversionRate), traffic: num(r.qualifiedTraffic) })),
    })
  }
  return out
}

// ── Iklan GMV Max ────────────────────────────────────────────────────────────
/**
 * @param o.start/o.end  'YYYY-MM-DD' (inklusif)
 * @param o.rows         creatives GMV Max yang snapshotDate-nya di rentang ini
 * @param o.prevRows     creatives rentang pembanding; [] / null = tak ada data
 * @param o.productNames { productId: nama } dari menu Produk
 */
export function buildAdsSnapshot(o) {
  const { brandName = '', builtAt = new Date().toISOString(), start, end } = o
  const pr = prevRange(start, end)
  const rows = o.rows || [], prevRows = o.prevRows || []
  const hasPrev = prevRows.length > 0
  const t = adsTotals(rows), tp = hasPrev ? adsTotals(prevRows) : null
  const th = { ...DEFAULT_THRESHOLDS, ...(o.thresholds || {}) }
  const vidCount = (rs) => new Set(rs.filter(r => r.creativeType === 'Video' && r.videoId && (r.cost || 0) > 0).map(r => r.videoId)).size
  const days = new Set(rows.map(r => r.snapshotDate).filter(Boolean)).size
  const want = daysBetween(start, end) + 1
  const warnings = []
  if (!rows.length) warnings.push('Tidak ada data GMV Max di rentang ini.')
  else if (days < want) warnings.push(`Snapshot GMV Max hanya ${days} dari ${want} hari di rentang ini.`)
  if (!hasPrev) warnings.push(`Tidak ada data GMV Max ${rangeLabel(pr.start, pr.end)} — kolom pembanding tidak tersedia.`)

  const kpis = [
    { key: 'cost', label: 'Biaya iklan', unit: 'rp', goodDown: true, cur: rows.length ? t.cost : null, prev: tp?.cost ?? null },
    { key: 'revenue', label: 'Omzet iklan', unit: 'rp', cur: rows.length ? t.revenue : null, prev: tp?.revenue ?? null },
    { key: 'roas', label: 'ROAS', unit: 'x', cur: t.roas, prev: tp?.roas ?? null },
    { key: 'orders', label: 'Pesanan', unit: 'num', cur: rows.length ? t.orders : null, prev: tp?.orders ?? null },
    { key: 'cpo', label: 'Biaya per pesanan', unit: 'rp', goodDown: true, cur: t.cpo, prev: tp?.cpo ?? null },
    { key: 'videos', label: 'Video beriklan', unit: 'num', cur: rows.length ? vidCount(rows) : null, prev: hasPrev ? vidCount(prevRows) : null },
  ]

  // ── Laba-rugi sederhana: margin produk (Kalkulator) × omzet per produk ──
  const mIdx = productMarginIndex(o.calcProducts)
  const marginOf = (rs) => {
    if (!mIdx.size || !rs.length) return { est: null, coverage: null }
    let est = 0, covered = 0, total = 0
    for (const pr0 of rollupProducts(rs)) {
      total += pr0.revenue
      const m = pr0.productId ? mIdx.get(String(pr0.productId).trim()) : undefined
      if (m === undefined) continue
      covered += pr0.revenue; est += pr0.revenue * m / 100
    }
    return { est: covered > 0 ? est : null, coverage: total > 0 ? covered / total : null }
  }
  const mc = marginOf(rows), mp = hasPrev ? marginOf(prevRows) : { est: null }
  if (!mIdx.size) warnings.push('Produk Kalkulator belum punya kode produk TikTok — estimasi margin tidak tersedia.')
  else if (mc.coverage !== null && mc.coverage < 0.5) warnings.push(`Estimasi margin hanya mencakup ${Math.round(mc.coverage * 100)}% omzet iklan.`)
  const lab = (m, c) => (m.est != null && c !== null ? m.est - c : null)
  const pnl = {
    rows: [
      { key: 'revenue', label: 'Omzet dari iklan GMV Max', kind: 'line', cur: rows.length ? t.revenue : null, prev: tp?.revenue ?? null },
      { key: 'margin', label: 'Estimasi margin kotor (sebelum iklan)', kind: 'line', cur: mc.est, prev: mp.est },
      { key: 'ads', label: 'Biaya iklan', kind: 'cost', cur: rows.length ? t.cost : null, prev: tp?.cost ?? null },
      { key: 'profit', label: 'Estimasi laba setelah iklan', kind: 'total', cur: lab(mc, rows.length ? t.cost : null), prev: hasPrev ? lab(mp, tp.cost) : null },
    ],
    marginCoverage: mc.coverage,
    note: 'Margin = margin rata-rata varian di Kalkulator × omzet iklan per produk. Estimasi, bukan laporan keuangan.',
  }

  // ── Tren mingguan & channel ──
  const wb = weekBuckets(start, end), wbPrev = weekBuckets(pr.start, pr.end)
  const trend = {
    title: 'Omzet iklan per minggu', unit: 'rp',
    weeks: wb.map((w, i) => {
      const cr = inDays(rows, w.start, w.end)
      const pw = wbPrev[i]
      return {
        label: `Mg ${i + 1} (${rangeLabel(w.start, w.end).replace(/ \d{4}$/, '')})`,
        cur: rows.length ? sum(cr, r => r.grossRevenue) : null,
        prev: hasPrev && pw ? sum(inDays(prevRows, pw.start, pw.end), r => r.grossRevenue) : null,
        cost: rows.length ? sum(cr, r => r.cost) : null,
      }
    }),
  }
  const ch = rollupChannels(rows), chp = hasPrev ? rollupChannels(prevRows) : null
  const sources = {
    title: 'Sumber omzet per channel',
    rows: CHANNELS.map(k => ({
      label: CHANNEL_LABEL[k], cur: ch[k].revenue, prev: chp ? chp[k].revenue : null,
      orders: ch[k].orders, prevOrders: chp ? chp[k].orders : null,
      cost: ch[k].cost, roas: num(ch[k].roas), share: ch.total > 0 ? ch[k].revenue / ch.total : 0,
    })).filter(r => r.cur > 0 || (r.prev ?? 0) > 0 || r.cost > 0),
  }

  // ── Produk ──
  const names = o.productNames || {}
  const prevProd = new Map((hasPrev ? rollupProducts(prevRows) : []).map(x => [x.productId || '__none__', x]))
  const allProd = rollupProducts(rows).filter(x => x.revenue > 0 || x.cost > 0)
  const totalRev = sum(allProd, x => x.revenue)
  const prodRow = (x) => ({
    name: trimText((x.productId && names[x.productId]) || (x.productId ? `Produk ${x.productId}` : '(tanpa produk)'), 160),
    productId: x.productId || null,
    gmv: x.revenue, prevGmv: hasPrev ? (prevProd.get(x.productId || '__none__')?.revenue ?? 0) : null,
    orders: x.orders, cost: x.cost, roas: num(x.roas), share: totalRev > 0 ? x.revenue / totalRev : 0,
  })
  const products = { count: allProd.length, top: allProd.slice(0, TOP_N).map(prodRow), quadrant: null }

  const ads = adsSection({ rows, thresholds: th, actionLog: o.actionLog, start, end })
  return {
    version: SNAPSHOT_VERSION, type: 'ads_gmvmax', brandName, builtAt,
    period: { start, end, label: rangeLabel(start, end) },
    prev: { ...pr, label: rangeLabel(pr.start, pr.end), available: hasPrev },
    kpis, pnl, trend, sources, products,
    ads: rows.length ? { ...ads, totals: t, appendixVideos: undefined } : null,
    team: teamSection(o.todoLogs, start, end),
    appendix: { products: allProd.slice(0, APPENDIX_MAX).map(prodRow), productsTotal: allProd.length, videos: rows.length ? ads.appendixVideos : null },
    dataSources: [
      { label: 'GMV Max', detail: `${days} hari snapshot ${rangeLabel(start, end)}${hasPrev ? `; pembanding ${rangeLabel(pr.start, pr.end)}` : ''}.` },
      { label: 'Kalkulator', detail: mc.coverage != null ? `Margin cocok untuk ${Math.round(mc.coverage * 100)}% omzet iklan.` : 'Tidak dipakai (tak ada produk yang cocok).' },
      { label: 'Log Optimasi', detail: `${ads.actions.count} tindakan tercatat di rentang ini.` },
      { label: 'Next To-do', detail: 'Catatan kerja tim (Selesai/Tunda/Naik) di rentang ini.' },
    ],
    warnings,
  }
}

// ── Campaign ─────────────────────────────────────────────────────────────────
/**
 * Hasil aktual satu campaign — hitungan SAMA dengan halaman Campaign
 * (utils/campaignMonitor.js): SKU campaign (varian aktif) dicocokkan ke pesanan
 * Performa Toko di periode efektifnya (hari jeda tak dihitung).
 * Pembanding = hari yang SAMA BANYAKNYA tepat sebelum periode pertama, SKU yang
 * sama — "sebelum campaign" — supaya kelihatan dampaknya.
 *
 * @param o.campaign      baris campaign (data/campaigns.js)
 * @param o.lines         SEMUA baris Performa Toko
 * @param o.calcProducts  produk Kalkulator (harga/HPP varian → margin aktual)
 * @param o.adsRows       creatives GMV Max di rentang campaign (opsional)
 */
export function buildCampaignSnapshot(o) {
  const { brandName = '', builtAt = new Date().toISOString(), campaign: c } = o
  const periods = campaignPeriods(c).filter(p => p.start && p.end)
  if (!periods.length) throw new Error('Campaign belum punya periode bertanggal lengkap.')
  const span = periodSpan(periods)
  const days = activeDays(periods) || daysBetween(span.start, span.end) + 1
  const base = { start: addDays(span.start, -days), end: addDays(span.start, -1) }
  const productMap = Object.fromEntries((o.calcProducts || []).map(p => [p.id, p]))
  const lines = o.lines || []
  const mon = monitorCampaign(c, lines, productMap)
  const inBase = (l) => { const d = localDay(l.t); return d >= base.start && d <= base.end }
  const baseAll = lines.filter(inBase)
  const hasPrev = baseAll.some(l => l.ok)
  const b = hasPrev ? aggregateLines(c, baseAll.filter(l => l.ok), productMap) : null
  const label = periods.length === 1 ? rangeLabel(span.start, span.end) : `${rangeLabel(span.start, span.end)} · ${periods.length} periode`
  // Data toko benar-benar mencakup periode campaign? Tanpa satu baris pun di
  // rentangnya, "0" itu bohong — hasilnya DATA TIDAK TERSEDIA (null).
  const covered = mon.hasStore && lines.some(l => { const d = localDay(l.t); return d >= span.start && d <= span.end })
  const warnings = []
  if (!mon.hasStore) warnings.push('Belum ada data Performa Toko — hasil aktual campaign tidak tersedia.')
  else if (!covered) warnings.push(`Data Performa Toko belum mencakup ${label} — import pesanan periode itu dulu untuk melihat hasil aktual.`)
  else if (!mon.items.some(i => i.sold)) warnings.push('Tidak ada pesanan SKU campaign di periode campaign (cek SKU di Kalkulator & data Performa Toko).')
  if (!hasPrev) warnings.push(`Tidak ada data Performa Toko ${rangeLabel(base.start, base.end)} — pembanding sebelum campaign tidak tersedia.`)
  const hasProfit = (a) => a && a.items.some(i => i.estProfit != null)
  const marginPct = (a) => (hasProfit(a) && a.totalGmv > 0 ? (a.totalProfit / a.totalGmv) * 100 : null)
  const count = mon.items.length

  const kpis = [
    { key: 'gmv', label: 'GMV SKU campaign', unit: 'rp', cur: covered ? mon.totalGmv : null, prev: b ? b.totalGmv : null },
    { key: 'orders', label: 'Pesanan', unit: 'num', cur: covered ? mon.campaignOrders : null, prev: b ? b.campaignOrders : null },
    { key: 'units', label: 'Unit terjual', unit: 'num', cur: covered ? mon.totalUnits : null, prev: b ? b.totalUnits : null },
    { key: 'profit', label: 'Estimasi laba kotor', unit: 'rp', cur: hasProfit(mon) ? mon.totalProfit : null, prev: hasProfit(b) ? b.totalProfit : null },
    { key: 'margin', label: 'Margin aktual', unit: 'pct', cur: marginPct(mon), prev: marginPct(b) },
    { key: 'sold', label: `SKU terjual (dari ${count})`, unit: 'num', cur: covered ? mon.soldSku : null, prev: b ? b.soldSku : null },
  ]
  const pnl = {
    rows: [
      { key: 'gmv', label: 'GMV SKU campaign', kind: 'line', cur: kpis[0].cur, prev: kpis[0].prev },
      { key: 'margin', label: 'Estimasi laba kotor (sebelum iklan)', kind: 'total', cur: kpis[3].cur, prev: kpis[3].prev },
    ],
    marginCoverage: mon.totalGmv > 0 ? sum(mon.items.filter(i => i.estProfit != null), i => i.gmv) / mon.totalGmv : null,
    note: 'Laba = (harga jual aktual − potongan marketplace − HPP) per unit dari Kalkulator × unit terjual. Biaya iklan tidak dialokasikan per campaign.',
  }

  // Tren: blok 7 hari sepanjang rentang campaign (hari jeda = 0), pembanding sebelum campaign.
  const okLines = lines.filter(l => l.ok)
  const gmvIn = (a, z, ls) => aggregateLines(c, ls.filter(l => { const d = localDay(l.t); return d >= a && d <= z }), productMap).totalGmv
  const curWin = okLines.filter(l => { const d = localDay(l.t); return d >= span.start && d <= span.end })
  const inPeriods = (d) => periods.some(p => d >= p.start && d <= p.end)
  const curEff = curWin.filter(l => inPeriods(localDay(l.t)))
  const bb = weekBuckets(base.start, base.end)
  const trend = {
    title: 'GMV SKU campaign per 7 hari', unit: 'rp',
    weeks: weekBuckets(span.start, span.end).map((w, i) => ({
      label: `Mg ${i + 1} (${rangeLabel(w.start, w.end).replace(/ \d{4}$/, '')})`,
      cur: covered ? gmvIn(w.start, w.end, curEff) : null,
      prev: hasPrev && bb[i] ? gmvIn(bb[i].start, bb[i].end, baseAll.filter(l => l.ok)) : null,
    })),
  }
  const perPeriod = periods.length > 1 ? mon.perPeriod : [{ ...periods[0], label: periodLabel(periods[0], 0), totalGmv: mon.totalGmv, ordersInWindow: mon.campaignOrders }]
  const totalP = sum(perPeriod, x => x.totalGmv)
  const sources = {
    title: 'Hasil per periode campaign',
    rows: perPeriod.map(x => ({ label: `${x.label} · ${rangeLabel(x.start, x.end)}`, cur: x.totalGmv, prev: null, orders: periods.length > 1 ? x.ordersInWindow : mon.campaignOrders, share: totalP > 0 ? x.totalGmv / totalP : 0 })),
  }

  const keyOf = (it) => `${it.productId}|${it.varIdx}`
  const baseByKey = new Map((b?.items || []).map(it => [keyOf(it), it]))
  const prodRow = (it) => ({
    name: trimText(it.name || it.sku || 'Varian', 160),
    gmv: it.gmv, prevGmv: b ? (baseByKey.get(keyOf(it))?.gmv ?? 0) : null,
    units: it.units, orders: null, share: mon.totalGmv > 0 ? it.gmv / mon.totalGmv : 0,
    price: num(it.actualPrice), campaignPrice: +it.price > 0 ? +it.price : null, margin: num(it.actMargin),
  })
  const rows = [...mon.items].sort((x, y) => y.gmv - x.gmv)
  const products = { count, top: rows.slice(0, TOP_N).map(prodRow), quadrant: null }

  const ads = o.adsRows && o.adsRows.length
    ? { ...adsSection({ rows: o.adsRows, thresholds: o.thresholds, actionLog: o.actionLog, start: span.start, end: span.end }), totals: adsTotals(o.adsRows) }
    : null
  return {
    version: SNAPSHOT_VERSION, type: 'campaign', brandName, builtAt,
    period: { start: span.start, end: span.end, label },
    prev: { ...base, label: `${rangeLabel(base.start, base.end)} (sebelum campaign)`, available: hasPrev },
    campaign: {
      name: trimText(c.name, 160), platform: c.platform || '', parent: trimText(c.parentCampaign || '', 120),
      periods: periods.map((p, i) => ({ label: periodLabel(p, i), start: p.start, end: p.end })),
      activeDays: days, items: count, excluded: (c.items || []).length - count,
      skipped: Array.isArray(c.skipped) ? c.skipped.length : 0,
    },
    kpis, pnl, trend, sources, products,
    ads: ads ? { ...ads, appendixVideos: undefined } : null,
    team: teamSection(o.todoLogs, span.start, span.end),
    appendix: { products: rows.slice(0, APPENDIX_MAX).map(prodRow), productsTotal: rows.length, videos: ads?.appendixVideos ?? null },
    dataSources: [
      { label: 'Campaign', detail: `${count} varian aktif · ${periods.length} periode · ${days} hari aktif.` },
      { label: 'Performa Toko', detail: `${curEff.length.toLocaleString('id-ID')} baris pesanan sah di periode campaign; dicocokkan per SKU (TikTok SKU ID lalu Seller SKU).` },
      { label: 'Kalkulator', detail: 'Harga & HPP varian untuk margin aktual.' },
      { label: 'GMV Max', detail: ads ? 'Snapshot di rentang campaign (seluruh iklan toko, bukan khusus campaign).' : 'Tidak ada snapshot di rentang campaign.' },
    ],
    warnings,
  }
}

// ── Halaman dokumen ──────────────────────────────────────────────────────────
export const DOC_PAGES = [
  { id: 'ringkasan', label: '1. Ringkasan' },
  { id: 'hasil', label: '2. Hasil' },
  { id: 'tren', label: '3. Tren & sumber' },
  { id: 'produk', label: '4. Produk' },
  { id: 'iklan', label: '5. Iklan' },
  { id: 'tim', label: '6. Kerja tim' },
  { id: 'rencana', label: '7. Rencana & catatan' },
  { id: 'lampProduk', label: 'Lampiran A · Semua produk' },
  { id: 'lampVideo', label: 'Lampiran B · Semua video' },
  { id: 'lampDefinisi', label: 'Lampiran C · Definisi' },
]
export const DEFAULT_SHOW = {
  ringkasan: true, hasil: true, tren: true, produk: true, iklan: true, tim: true, rencana: true,
  lampProduk: false, lampVideo: false, lampDefinisi: false,
}
/** Bersihkan pilihan halaman (hanya boolean untuk id yang dikenal). */
export function cleanShow(v) {
  const out = { ...DEFAULT_SHOW }
  if (v && typeof v === 'object') for (const pg of DOC_PAGES) if (typeof v[pg.id] === 'boolean') out[pg.id] = v[pg.id]
  return out
}
export const EMPTY_TEXTS = { summary: '', insights: '', plan: '', notes: '' }
export function cleanTexts(v) {
  const out = { ...EMPTY_TEXTS }
  if (v && typeof v === 'object') for (const k of Object.keys(EMPTY_TEXTS)) if (typeof v[k] === 'string') out[k] = v[k].slice(0, 8000)
  return out
}
/** Halaman yang benar-benar dirender: Iklan / Lampiran video hilang bila datanya tak ada. */
export function visiblePages(snapshot, show) {
  const sh = cleanShow(show)
  return DOC_PAGES.filter(pg => sh[pg.id]
    && (pg.id !== 'lampVideo' || !!snapshot?.appendix?.videos))
}
