import { describe, it, expect } from 'vitest'
import {
  buildStoreMonthlySnapshot, buildAdsSnapshot, prevRange, rangeLabel, prevMonth, monthRange,
  teamSection, adsSection, quadrantSection, cleanShow, cleanTexts, visiblePages, DEFAULT_SHOW, trimText,
  skuMarginIndex, storeMarginEstimate, productMarginIndex, buildStoreCustomSnapshot, buildCampaignSnapshot,
} from '../reportSnapshot'
import { productVariations } from '../product'

// Data rekaan — bukan data toko nyata.
const at = (iso) => new Date(`${iso}T12:00:00`).getTime()
const line = (iso, o, r, extra = {}) => ({
  t: at(iso), w: Math.min(4, Math.ceil(+iso.slice(8) / 7)), o, r, q: 1, ok: true,
  p: 'Produk A', k: 'SKU-A', kid: '', b: `pembeli-${o}`, src: 'shopee', m: 'Shopee',
  day: 1, hr: 10, pr: 'Jawa', ci: 'Kota', pay: 'COD', ...extra,
})
const CALC = [{
  id: 'c1', name: 'Produk A', kode_produk: 'P1',
  fees: { platform: 'shopee', cAdminManual: '10' },
  variations: [{ sku: 'sku-a', hpp: '40000', jual: '100000' }],
}]
const marginA = productVariations(CALC[0])[0].calc.marginNoAd

const storeLines = [
  // Oktober 2026
  line('2026-10-02', 'o1', 100000),
  line('2026-10-09', 'o2', 200000, { src: 'tiktok', m: 'TikTok', p: 'Produk B', k: 'SKU-B' }),
  line('2026-10-23', 'o3', 300000),
  line('2026-10-24', 'o4', 50000, { ok: false }),
  // September 2026
  line('2026-09-05', 'p1', 150000),
  line('2026-09-20', 'p2', 150000, { src: 'tiktok', m: 'TikTok', p: 'Produk B', k: 'SKU-B' }),
]

describe('trimText', () => {
  const lone = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/
  it('tak memotong emoji di tengah (JSON tetap valid untuk PostgREST)', () => {
    const s = `${'a'.repeat(118)}🚨🚨🔥`
    const out = trimText(s, 120)
    expect(lone.test(out)).toBe(false)
    expect(Array.from(out)).toHaveLength(120)
    expect(out.endsWith('…')).toBe(true)
  })
  it('membuang surrogate yatim dari data sumber', () => {
    expect(trimText('judul \ud83d rusak', 50)).toBe('judul  rusak')
  })
})

describe('helper periode', () => {
  it('prevRange = rentang sama panjang tepat sebelumnya', () => {
    expect(prevRange('2026-10-01', '2026-10-31')).toEqual({ start: '2026-08-31', end: '2026-09-30' })
    expect(prevRange('2026-10-10', '2026-10-16')).toEqual({ start: '2026-10-03', end: '2026-10-09' })
  })
  it('prevMonth & monthRange menyeberang tahun dengan benar', () => {
    expect(prevMonth('2026-01')).toBe('2025-12')
    expect(monthRange('2026-02')).toEqual({ start: '2026-02-01', end: '2026-02-28' })
  })
  it('rangeLabel ringkas', () => {
    expect(rangeLabel('2026-10-01', '2026-10-31')).toBe('1–31 Okt 2026')
    expect(rangeLabel('2026-09-25', '2026-10-03')).toBe('25 Sep – 3 Okt 2026')
    expect(rangeLabel('2025-12-28', '2026-01-03')).toBe('28 Des 2025 – 3 Jan 2026')
  })
})

describe('buildStoreMonthlySnapshot', () => {
  const snap = buildStoreMonthlySnapshot({
    brandName: 'Toko Contoh', builtAt: '2026-11-01T00:00:00.000Z', month: '2026-10',
    lines: storeLines, calcProducts: CALC,
    adsDays: [{ date: '2026-10-01', cost: 20000 }, { date: '2026-10-02', cost: 30000 }, { date: '2026-09-15', cost: 10000 }],
    todoLogs: [],
  })
  const kpi = (k) => snap.kpis.find(x => x.key === k)

  it('KPI bulan ini vs bulan lalu', () => {
    expect(snap.type).toBe('store_monthly')
    expect(snap.period).toMatchObject({ start: '2026-10-01', end: '2026-10-31', label: 'Oktober 2026' })
    expect(snap.prev).toMatchObject({ label: 'September 2026', available: true })
    expect(kpi('gmv')).toMatchObject({ cur: 600000, prev: 300000 })
    expect(kpi('orders')).toMatchObject({ cur: 3, prev: 2 })
    expect(kpi('aov').cur).toBe(200000)
    expect(kpi('cancel').cur).toBe(25)      // 1 batal ÷ (3 sah + 1 batal)
    expect(kpi('cancel').goodDown).toBe(true)
  })

  it('laba-rugi: margin Kalkulator hanya dari SKU yang cocok; biaya iklan dari GMV Max', () => {
    const row = (k) => snap.pnl.rows.find(r => r.key === k)
    const est = (100000 + 300000) * marginA / 100   // SKU-A saja; SKU-B tak ada di Kalkulator
    expect(row('margin').cur).toBeCloseTo(est, 6)
    expect(snap.pnl.marginCoverage).toBeCloseTo(400000 / 600000, 6)
    expect(row('ads')).toMatchObject({ cur: 50000, prev: 10000 })
    expect(row('profit').cur).toBeCloseTo(est - 50000, 6)
  })

  it('tren mingguan & sumber per marketplace', () => {
    expect(snap.trend.weeks.map(w => w.cur)).toEqual([100000, 200000, 0, 300000])
    expect(snap.trend.weeks.map(w => w.prev)).toEqual([150000, 0, 150000, 0])
    const sh = snap.sources.rows.find(r => r.label === 'Shopee')
    expect(sh).toMatchObject({ cur: 400000, prev: 150000, orders: 2 })
  })

  it('produk: top + pembatalan per produk + appendix', () => {
    expect(snap.products.top[0]).toMatchObject({ name: 'Produk A', gmv: 400000, prevGmv: 150000 })
    expect(snap.products.top[0].cancelRate).toBeCloseTo(100 / 3, 6)
    expect(snap.appendix.products).toHaveLength(2)
    expect(snap.products.quadrant).toBeNull()
  })

  it('tanpa GMV Max di bulan itu → bagian Iklan null, bukan nol', () => {
    expect(snap.ads).toBeNull()
    expect(snap.appendix.videos).toBeNull()
  })

  it('bisa disimpan sebagai JSON tanpa kehilangan isi (snapshot beku)', () => {
    const copy = JSON.parse(JSON.stringify(snap))
    expect(copy.kpis).toEqual(snap.kpis)
    expect(copy.pnl).toEqual(snap.pnl)
    // Data sumber berubah sesudahnya → snapshot yang tersimpan tak ikut berubah.
    storeLines.push(line('2026-10-25', 'o9', 999999))
    expect(copy.kpis.find(x => x.key === 'gmv').cur).toBe(600000)
    storeLines.pop()
  })
})

describe('null = data tidak tersedia', () => {
  it('tanpa bulan pembanding: prev null (bukan 0) dan ada peringatan', () => {
    const s = buildStoreMonthlySnapshot({ month: '2026-10', lines: storeLines.filter(l => new Date(l.t).getMonth() === 9) })
    expect(s.prev.available).toBe(false)
    for (const k of s.kpis) expect(k.prev).toBeNull()
    expect(s.trend.weeks.every(w => w.prev === null)).toBe(true)
    expect(s.warnings.some(w => w.includes('September 2026'))).toBe(true)
  })
  it('tanpa Kalkulator & tanpa GMV Max: margin, biaya iklan, laba = null', () => {
    const s = buildStoreMonthlySnapshot({ month: '2026-10', lines: storeLines })
    for (const r of s.pnl.rows.filter(x => x.key !== 'gmv')) { expect(r.cur).toBeNull(); expect(r.prev).toBeNull() }
    expect(s.pnl.rows[0].cur).toBe(600000)
  })
  it('bulan tanpa pesanan: KPI rasio null', () => {
    const s = buildStoreMonthlySnapshot({ month: '2026-12', lines: storeLines })
    expect(s.kpis.find(k => k.key === 'aov').cur).toBeNull()
    expect(s.kpis.find(k => k.key === 'cancel').cur).toBeNull()
    expect(s.trend.weeks.every(w => w.cur === null)).toBe(true)
  })
})

describe('margin', () => {
  it('TikTok SKU ID (variationId) didahulukan dari Seller SKU', () => {
    const idx = skuMarginIndex([
      { fees: { platform: 'shopee', cAdminManual: '0' }, variations: [{ sku: 'x', variationId: 'K1', hpp: '50', jual: '100' }] },
      { fees: { platform: 'shopee', cAdminManual: '0' }, variations: [{ sku: 'y', hpp: '90', jual: '100' }] },
    ])
    const e = storeMarginEstimate([{ r: 100, kid: 'k1', k: 'y' }], idx)
    expect(e.est).toBeCloseTo(idx.byKid.get('k1'), 6)
    expect(e.coverage).toBe(1)
  })
  it('tak ada yang cocok → est null', () => {
    const e = storeMarginEstimate([{ r: 100, k: 'zzz' }], skuMarginIndex(CALC))
    expect(e.est).toBeNull()
    expect(e.coverage).toBe(0)
  })
  it('indeks produk iklan memakai kode_produk', () => {
    expect(productMarginIndex(CALC).get('P1')).toBeCloseTo(marginA, 6)
  })
})

// ── Iklan ──
const cr = (date, videoId, cost, revenue, extra = {}) => ({
  creativeType: 'Video', videoId, videoTitle: `Video ${videoId}`, tiktokAccount: 'kreator_satu',
  cost, grossRevenue: revenue, skuOrders: revenue ? 1 : 0, impressions: 1000, clicks: 10,
  campaignName: 'Campaign Contoh', campaignId: 'c1', productId: 'P1', snapshotDate: date, period: date.slice(0, 7), ...extra,
})
const adRows = [
  cr('2026-10-01', 'v1', 100000, 1000000),
  cr('2026-10-03', 'v1', 50000, 500000),
  cr('2026-10-09', 'v2', 200000, 100000, { tiktokAccount: 'kreator_dua' }),
  cr('2026-10-10', null, 30000, 300000, { creativeType: 'Product card', videoId: null, tiktokAccount: null }),
  cr('2026-10-11', 'v3', 10000, 90000, { campaignName: 'LIVE Contoh' }),
]
const adPrev = [cr('2026-09-25', 'v1', 100000, 400000)]

describe('buildAdsSnapshot', () => {
  const snap = buildAdsSnapshot({
    brandName: 'Toko Contoh', builtAt: '2026-10-15T00:00:00.000Z', start: '2026-10-01', end: '2026-10-14',
    rows: adRows, prevRows: adPrev, calcProducts: CALC, productNames: { P1: 'Produk A' },
    thresholds: { roasGood: 6, roasBad: 4, spendFloor: 50000 },
    actionLog: [
      { id: 1, created_at: '2026-10-05T03:00:00Z', snapshot_date: '2026-10-04', action_tag: 'scale', video_title: 'Video v1', body: 'Naikkan budget' },
      { id: 2, created_at: '2026-09-20T03:00:00Z', snapshot_date: '2026-09-20', action_tag: 'kill', body: 'di luar periode' },
    ],
    todoLogs: [],
  })
  const kpi = (k) => snap.kpis.find(x => x.key === k)

  it('KPI & pembanding rentang sama panjang', () => {
    expect(snap.prev).toMatchObject({ start: '2026-09-17', end: '2026-09-30', available: true })
    expect(kpi('cost')).toMatchObject({ cur: 390000, prev: 100000, goodDown: true })
    expect(kpi('revenue')).toMatchObject({ cur: 1990000, prev: 400000 })
    expect(kpi('roas').cur).toBeCloseTo(1990000 / 390000, 6)
    expect(kpi('videos').cur).toBe(3)
  })

  it('tren 7 harian & channel video/card/live', () => {
    expect(snap.trend.weeks).toHaveLength(2)
    expect(snap.trend.weeks[0]).toMatchObject({ cur: 1500000, cost: 150000 })
    expect(snap.trend.weeks[1]).toMatchObject({ cur: 490000, prev: 400000 })
    const labels = snap.sources.rows.map(r => r.label)
    expect(labels).toEqual(['Video', 'Product card', 'Live'])
  })

  it('video terbaik/terburuk, kreator menang/rugi, tindakan di periode saja', () => {
    expect(snap.ads.best[0]).toMatchObject({ videoId: 'v1', revenue: 1500000 })
    expect(snap.ads.worst.map(v => v.videoId)).toEqual(['v2'])
    expect(snap.ads.winners.map(c => c.account)).toContain('kreator_satu')
    expect(snap.ads.losers.map(c => c.account)).toEqual(['kreator_dua'])
    expect(snap.ads.actions.count).toBe(1)
    expect(snap.ads.actions.byTag).toEqual([{ tag: 'scale', n: 1 }])
  })

  it('laba-rugi dari margin produk Kalkulator', () => {
    const m = snap.pnl.rows.find(r => r.key === 'margin')
    expect(m.cur).toBeCloseTo(1990000 * marginA / 100, 4)
    expect(snap.pnl.rows.find(r => r.key === 'profit').cur).toBeCloseTo(1990000 * marginA / 100 - 390000, 4)
    expect(snap.products.top[0]).toMatchObject({ name: 'Produk A', gmv: 1990000, prevGmv: 400000 })
  })

  it('tanpa data sama sekali → semua KPI null & bagian Iklan null', () => {
    const s = buildAdsSnapshot({ start: '2026-10-01', end: '2026-10-07', rows: [], prevRows: [] })
    expect(s.kpis.every(k => k.cur === null && k.prev === null)).toBe(true)
    expect(s.ads).toBeNull()
    expect(s.appendix.videos).toBeNull()
    expect(s.pnl.rows.every(r => r.cur === null)).toBe(true)
  })
})

describe('bagian lain', () => {
  it('teamSection menghitung log di periode (WIB)', () => {
    const logs = [
      { todo_key: 'iklan:boros:v1', user_id: 'u1', user_name: 'Ana', action: 'selesai', detail: 'dikerjakan', tab: 'iklan', title: 'Video boros', created_at: '2026-10-02T03:00:00Z', check_result: 'membaik' },
      { todo_key: 'campaign:daftar:c1', user_id: 'u2', user_name: 'Budi', action: 'tunda', detail: 'belum_sempat', tab: 'campaign', title: 'Daftar campaign', created_at: '2026-10-03T03:00:00Z', check_result: '' },
      // 31 Okt 20:00 UTC = 1 Nov WIB → di luar Oktober
      { todo_key: 'iklan:boros:v2', user_id: 'u1', user_name: 'Ana', action: 'selesai', detail: 'dikerjakan', tab: 'iklan', created_at: '2026-10-31T20:00:00Z', check_result: '' },
    ]
    const t = teamSection(logs, '2026-10-01', '2026-10-31')
    expect(t).toMatchObject({ total: 2, selesai: 1, tunda: 1, naik: 0 })
    expect(t.cek.membaik).toBe(1)
    expect(t.kategori.iklan.selesai).toBe(1)
    expect(t.recent[0].detail).toBe('Belum sempat')
    expect(teamSection([], '2026-10-01', '2026-10-31').total).toBe(0)
  })

  it('nama PIC berbentuk email disamarkan (snapshot bisa dibuka publik)', () => {
    const logs = [
      { todo_key: 'iklan:a', user_id: 'u1', user_name: 'satu@contoh.com', action: 'selesai', detail: 'dikerjakan', tab: 'iklan', created_at: '2026-10-02T03:00:00Z' },
      { todo_key: 'iklan:b', user_id: 'u2', user_name: 'dua@contoh.com', action: 'tunda', detail: 'belum_sempat', tab: 'iklan', created_at: '2026-10-03T03:00:00Z' },
      { todo_key: 'iklan:c', user_id: 'u1', user_name: 'satu@contoh.com', action: 'selesai', detail: 'dikerjakan', tab: 'iklan', created_at: '2026-10-04T03:00:00Z' },
      { todo_key: 'iklan:d', user_id: 'u3', user_name: 'Cici', action: 'selesai', detail: 'dikerjakan', tab: 'iklan', created_at: '2026-10-05T03:00:00Z' },
    ]
    const t = teamSection(logs, '2026-10-01', '2026-10-31')
    expect(JSON.stringify(t)).not.toContain('@')
    expect(t.people.map(p => p.nama).sort()).toEqual(['Anggota tim 1', 'Anggota tim 2', 'Cici'])
    expect(t.people.find(p => p.nama === 'Anggota tim 1').selesai).toBe(2)
  })

  it('adsSection memakai ambang default bila kosong', () => {
    const a = adsSection({ rows: adRows, start: '2026-10-01', end: '2026-10-31' })
    expect(a.thresholds.roasBad).toBe(4)
  })

  it('quadrantSection: null tanpa data; jumlah per kuadran', () => {
    expect(quadrantSection(null)).toBeNull()
    const q = quadrantSection({ products: [
      { quadrant: 1, nama_produk: 'A', gmv: 10 }, { quadrant: 1, nama_produk: 'B', gmv: 30 }, { quadrant: 4, nama_produk: 'C', gmv: 5 },
    ] })
    expect(q.total).toBe(3)
    expect(q.groups[0]).toMatchObject({ q: 1, count: 2, gmv: 40 })
    expect(q.groups[0].top[0].name).toBe('B')
    expect(q.groups[1].count).toBe(0)
  })

  it('cleanShow/cleanTexts/visiblePages', () => {
    expect(cleanShow({ ringkasan: false, ngawur: true, lampProduk: 'ya' })).toEqual({ ...DEFAULT_SHOW, ringkasan: false })
    expect(cleanTexts({ summary: 'x', lain: 'y' })).toEqual({ summary: 'x', insights: '', plan: '', notes: '' })
    const ids = visiblePages({ appendix: { videos: null } }, { lampVideo: true, lampProduk: true }).map(p => p.id)
    expect(ids).toContain('lampProduk')
    expect(ids).not.toContain('lampVideo')
  })
})

// ── Fase 2: toko periode bebas & campaign ──

describe('buildStoreCustomSnapshot', () => {
  const s = buildStoreCustomSnapshot({ start: '2026-10-01', end: '2026-10-14', lines: storeLines })
  it('rentang bebas & pembanding sama panjang', () => {
    expect(s.type).toBe('store_custom')
    expect(s.period).toMatchObject({ start: '2026-10-01', end: '2026-10-14', label: '1–14 Okt 2026' })
    expect(s.prev).toMatchObject({ start: '2026-09-17', end: '2026-09-30', available: true })
    expect(s.kpis.find(k => k.key === 'gmv')).toMatchObject({ cur: 300000, prev: 150000 })
  })
  it('tren per 7 hari', () => {
    expect(s.trend.weeks.map(w => w.cur)).toEqual([100000, 200000])
    expect(s.trend.weeks.map(w => w.prev)).toEqual([150000, 0])
  })
})

describe('buildCampaignSnapshot', () => {
  const camp = {
    name: 'Campaign Contoh', platform: 'shopee',
    periods: [{ label: 'Gajian', start: '2026-10-20', end: '2026-10-24' }],
    items: [
      { productId: 'c1', varIdx: 0, sku: 'SKU-A', name: 'Produk A', price: '100000' },
      { productId: 'c1', varIdx: 0, sku: 'SKU-X', name: 'Produk X', price: '50000', excluded: true },
    ],
  }
  const lines = [
    line('2026-10-23', 'o3', 300000),                               // di periode, SKU campaign
    line('2026-10-21', 'o5', 90000, { p: 'Produk B', k: 'SKU-B' }), // di periode, bukan SKU campaign
    line('2026-10-16', 'b1', 120000),                               // 5 hari sebelum → pembanding
    line('2026-10-02', 'o1', 100000),                               // jauh sebelum → tak dihitung
  ]
  const s = buildCampaignSnapshot({ brandName: 'Toko Contoh', campaign: camp, lines, calcProducts: CALC })
  const kpi = (k) => s.kpis.find(x => x.key === k)

  it('hanya SKU campaign di periode efektifnya; varian dikecualikan tak ikut', () => {
    expect(s.type).toBe('campaign')
    expect(s.campaign).toMatchObject({ name: 'Campaign Contoh', items: 1, excluded: 1, activeDays: 5 })
    expect(kpi('gmv')).toMatchObject({ cur: 300000, prev: 120000 })
    expect(kpi('orders').cur).toBe(1)
    expect(kpi('sold').label).toBe('SKU terjual (dari 1)')
  })
  it('pembanding = hari sama banyaknya sebelum campaign', () => {
    expect(s.prev).toMatchObject({ start: '2026-10-15', end: '2026-10-19', available: true })
  })
  it('margin aktual dari Kalkulator; produk membawa harga aktual', () => {
    expect(kpi('profit').cur).not.toBeNull()
    expect(s.products.top[0]).toMatchObject({ name: 'Produk A', gmv: 300000, prevGmv: 120000, price: 300000, campaignPrice: 100000 })
  })
  it('campaign tanpa tanggal → galat jelas', () => {
    expect(() => buildCampaignSnapshot({ campaign: { name: 'x', items: [] }, lines })).toThrow(/periode/)
  })
})

describe('buildCampaignSnapshot · data toko belum mencakup periode', () => {
  it('angka aktual null (Data tidak tersedia), bukan 0', () => {
    const camp = { name: 'Nanti', periods: [{ start: '2026-11-25', end: '2026-11-25' }], items: [{ productId: 'c1', varIdx: 0, sku: 'SKU-A', name: 'Produk A', price: '1' }] }
    const s = buildCampaignSnapshot({ campaign: camp, lines: storeLines })
    for (const k of s.kpis) expect(k.cur).toBeNull()
    expect(s.warnings.some(w => w.includes('belum mencakup'))).toBe(true)
    expect(s.trend.weeks.every(w => w.cur === null)).toBe(true)
  })
})
