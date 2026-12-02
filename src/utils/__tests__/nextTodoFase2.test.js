import { describe, it, expect } from 'vitest'
import { produkTodos, entityOf, BATAL_MIN_PESANAN } from '../nextTodo'
import { productCancelRates } from '../storeAnalytics'
import { nilaiCek, cekJenis, perluDicek, logPerluDicek, jendelaCek, catatanCek, hariWib, CEK_HARI, BATAS_HARI } from '../nextTodoCheck'
import { pickDaily, sisaTugas, popupDue, snapshotOf, isUrgent, jendelaBuka, wibNow, MAX_HARIAN, MAX_PELUANG } from '../nextTodoDaily'
import { rekapPic, riwayatRekap } from '../nextTodoRekap'

// Semua data rekaan — repo publik.
const byKind = (list, kind) => list.filter(t => t.kind === kind)

describe('produkTodos — Kuadran HT·LC', () => {
  const BENCH = { trafficThreshold: 1000, conversionThreshold: 3 }
  const qp = (o) => ({
    canonicalProductId: o.id, nama_produk: o.name || `Produk ${o.id}`, shortName: o.name || `Produk ${o.id}`,
    quadrant: o.q ?? 3, qualifiedTraffic: o.traffic ?? 5000, conversionRate: o.cr ?? 1,
    ctr: o.ctr ?? 4, atcRate: o.atc ?? 10, buyers: o.buyers ?? 50, gmv: o.gmv ?? 5000000,
  })
  it('Q3 dengan sampel cukup → to-do dengan saran per tahap funnel & potensi GMV', () => {
    const products = [qp({ id: 'a', ctr: 1 }), qp({ id: 'b', q: 1, cr: 5 }), qp({ id: 'c', ctr: 5, atc: 12 }), qp({ id: 'd', buyers: 1 })]
    const t = byKind(produkTodos({ quadrant: { products, benchmark: BENCH, periodValue: '2026-11' } }), 'q3')
    expect(t.map(x => x.key.split(':')[2])).toEqual(['a', 'c'])            // b bukan Q3, d sampel kurang
    expect(t[0].key).toBe('produk:q3:a:discovery:2026-11')                  // CTR di bawah median → masalah klik
    expect(t[0].reason).toMatch(/^HT·LC — Penemuan \(klik\)/)
    expect(t[0].stake).toBeGreaterThan(0)
  })
})

describe('produkTodos — produk turun (tab Tren)', () => {
  it('perpindahan ke kuadran lebih buruk karena performa jadi to-do', () => {
    const b = { trafficThreshold: 1000, conversionThreshold: 3 }
    const p = (traffic, cr, gmv) => ({ canonicalProductId: 'x', nama_produk: 'Produk X', qualifiedTraffic: traffic, conversionRate: cr, gmv })
    const views = [
      { periodValue: '2026-10', label: 'Okt', benchmark: b, products: [p(5000, 5, 9000000)] },
      { periodValue: '2026-11', label: 'Nov', benchmark: b, products: [p(5000, 1, 3000000)] },
    ]
    const [t] = byKind(produkTodos({ trendViews: views }), 'turun')
    expect(t.key).toBe('produk:turun:x:2026-11')
    expect(t.stake).toBe(6000000)
    expect(t.reason).toMatch(/^Turun Q1 → Q3/)
  })
})

describe('produkTodos — kesehatan produk (Kalkulator)', () => {
  const P = (id, variations) => ({ id, name: `Produk ${id}`, fees: { platform: 'tiktok' }, variations })
  it('varian rugi → kritis; margin < 20% → tak layak iklan; sehat → tidak ada', () => {
    const calcProducts = [
      P('rugi', [{ name: 'A', hpp: '95000', jual: '80000' }, { name: 'B', hpp: '10000', jual: '99000' }]),
      P('tipis', [{ name: 'A', hpp: '80000', jual: '100000' }]),
      P('sehat', [{ name: 'A', hpp: '10000', jual: '100000' }]),
      P('kosong', [{ name: 'A', hpp: '10000', jual: '' }]),
    ]
    const out = produkTodos({ calcProducts })
    expect(byKind(out, 'produk-rugi').map(t => t.key.split(':')[2])).toEqual(['rugi'])
    expect(byKind(out, 'produk-rugi')[0].severity).toBe('critical')
    expect(byKind(out, 'tipis').map(t => t.key.split(':')[2])).toEqual(['tipis'])
    expect(out).toHaveLength(2)
  })
  it('kunci ikut berubah bila harga/HPP diubah', () => {
    const k = (jual) => produkTodos({ calcProducts: [P('r', [{ hpp: '90000', jual }])] })[0].key
    expect(k('80000')).not.toBe(k('85000'))
  })
})

describe('pembatalan per produk', () => {
  const L = (o, p, ok, r, t = '2026-11-10T10:00:00') => ({ o, p, ok, r, q: 1, t })
  const lines = [
    ...Array.from({ length: 10 }, (_, i) => L(`ok${i}`, 'Produk A', true, 100000)),
    ...Array.from({ length: 6 }, (_, i) => L(`bt${i}`, 'Produk A', false, 100000)),
    ...Array.from({ length: 10 }, (_, i) => L(`b${i}`, 'Produk B', true, 50000)),
    L('bb', 'Produk B', false, 50000),
    L('lama', 'Produk A', false, 100000, '2026-10-01T10:00:00'),
  ]
  it('definisi sama dengan cancelRate toko: batal ÷ (sah + batal), per bulan', () => {
    const [a] = productCancelRates(lines, { month: '2026-11' })
    expect(a).toMatchObject({ name: 'Produk A', orders: 10, cancelled: 6, lostGmv: 600000 })
    expect(a.rate).toBeCloseTo(37.5)
  })
  it('to-do hanya bila batal ≥ ambang; ≥25% kritis; memakai bulan terakhir data', () => {
    const t = byKind(produkTodos({ store: { lines } }), 'batal')
    expect(t).toHaveLength(1)
    expect(t[0].severity).toBe('critical')
    expect(t[0].key).toBe('produk:batal:Produk%20A:2026-11')
    expect(BATAL_MIN_PESANAN).toBe(5)
  })
})

describe('entityOf — identitas lintas kondisi', () => {
  it('membuang sidik kondisi; jenis borongan tanpa entitas', () => {
    expect(entityOf('iklan:boros:v1:besar:<1')).toBe('iklan:boros:v1')
    expect(entityOf('campaign:daftar:k1:2026-09-12')).toBe('campaign:daftar:k1')
    expect(entityOf('iklan:stale:2026-10-26')).toBe('iklan:stale')
    expect(entityOf('iklan:pikat:2026-09-10T01:00:00Z')).toBe('iklan:pikat')
  })
})

describe('cek 7 hari', () => {
  const SELESAI = '2026-11-01T03:00:00Z'   // 1 Nov WIB
  const at = (d) => `2026-11-${String(d).padStart(2, '0')}T05:00:00Z`
  it('jenis cek dari kunci; "tidak perlu tindakan" tak dicek', () => {
    expect(cekJenis('iklan:boros:v1:x')).toBe('kondisi')
    expect(cekJenis('iklan:boost:v1:x')).toBe('naik')
    expect(cekJenis('campaign:keputusan:k1:x')).toBeNull()
    expect(perluDicek('campaign:daftar:k1:-', 'dikerjakan')).toBe(true)
    expect(perluDicek('campaign:daftar:k1:-', 'tidak_perlu')).toBe(false)
  })
  it('log "Tidak perlu tindakan" & jenis tak dicek tidak ikut dicek', () => {
    const logs = [
      { id: 1, todo_key: 'iklan:boost:v1:x', detail: 'tidak_perlu' },
      { id: 2, todo_key: 'iklan:boost:v2:x', detail: 'dikerjakan' },
      { id: 3, todo_key: 'campaign:keputusan:k1:x', detail: 'dikerjakan' },
      { id: 4, todo_key: 'campaign:daftar:k2:-', detail: 'diteruskan' },
    ]
    expect(logPerluDicek(logs).map(l => l.id)).toEqual([2, 4])
  })
  it(`belum waktunya (≤${CEK_HARI} hari) → menunggu`, () => {
    expect(nilaiCek({ todoKey: 'campaign:daftar:k1:-', selesai: SELESAI, now: at(8), dataSampai: '2026-11-08', masih: false })).toBeNull()
  })
  it('kondisi: hilang → membaik, masih ada → belum', () => {
    const b = { todoKey: 'campaign:daftar:k1:-', selesai: SELESAI, now: at(9), dataSampai: '2026-11-09' }
    expect(nilaiCek({ ...b, masih: false })).toEqual({ hasil: 'membaik' })
    expect(nilaiCek({ ...b, masih: true })).toEqual({ hasil: 'belum' })
  })
  it('data belum lengkap = tetap menunggu, bukan "belum"; lewat batas → tak terukur', () => {
    const b = { todoKey: 'iklan:boros:v1:x', selesai: SELESAI, masih: true, dataSampai: '2026-10-26' }
    expect(nilaiCek({ ...b, now: at(15) })).toBeNull()
    expect(nilaiCek({ ...b, now: `2026-11-${1 + BATAS_HARI + 1}T05:00:00Z` })).toEqual({ hasil: 'tak_terukur' })
  })
  it('naik: ≥10% → membaik (termasuk tepat 10%), kurang → belum, angka kosong → menunggu', () => {
    const b = { todoKey: 'iklan:boost:v1:x', selesai: SELESAI, now: at(10), dataSampai: '2026-11-09' }
    expect(nilaiCek({ ...b, before: 100, after: 110 }).hasil).toBe('membaik')
    expect(nilaiCek({ ...b, before: 100, after: 105 }).hasil).toBe('belum')
    expect(nilaiCek({ ...b, before: 0, after: 0 }).hasil).toBe('belum')
    expect(nilaiCek({ ...b, before: null, after: 120 })).toBeNull()
  })
  it('jendela & hari WIB', () => {
    expect(hariWib('2026-11-01T18:00:00Z')).toBe('2026-11-02')
    expect(jendelaCek(SELESAI)).toEqual({ before: ['2026-10-25', '2026-10-31'], after: ['2026-11-02', '2026-11-08'] })
    expect(catatanCek('iklan:boros:v1:x', 'Admin', SELESAI)).toBe('Cek 7 hari: video masih boros sejak ditangani Admin (1 Nov)')
  })
})

describe('Tugas hari ini', () => {
  const T = (key, severity, o = {}) => ({ key, tab: o.tab || 'iklan', kind: 'k', severity, title: key, reason: '', stake: o.stake || 0, escalated: o.escalated || null })
  it(`maks ${MAX_HARIAN}, kritis dulu, bergiliran antar-tab, peluang ≤${MAX_PELUANG} disisipkan tiap tugas ke-3`, () => {
    const todos = [
      ...Array.from({ length: 6 }, (_, i) => T(`ik${i}`, 'warning', { tab: 'iklan', stake: 100 - i })),
      ...Array.from({ length: 3 }, (_, i) => T(`cp${i}`, 'warning', { tab: 'campaign', stake: 50 - i })),
      T('krit', 'critical', { tab: 'produk' }),
      ...Array.from({ length: 5 }, (_, i) => T(`g${i}`, 'growth', { stake: 10 - i })),
    ]
    const out = pickDaily(todos).map(t => t.key)
    expect(out).toHaveLength(MAX_HARIAN)
    expect(out.slice(0, 3)).toEqual(['krit', 'ik0', 'g0'])
    expect(out.slice(3, 6)).toEqual(['cp0', 'ik1', 'g1'])
    expect(out.filter(k => k.startsWith('g'))).toHaveLength(MAX_PELUANG)
  })
  it('yang naik ke Owner hanya di daftar Owner, selalu di depan, dan mendesak', () => {
    const todos = [T('a', 'warning'), T('naik', 'warning', { escalated: { count: 3 } })]
    expect(pickDaily(todos, { isOwner: false }).map(t => t.key)).toEqual(['a'])
    expect(pickDaily(todos, { isOwner: true }).map(t => t.key)).toEqual(['naik', 'a'])
    expect(isUrgent(todos[1])).toBe(true)
    expect(snapshotOf(todos[1]).urgent).toBe(true)
  })
  it('sisa = snapshot dikurangi yang selesai / masih ditunda', () => {
    const now = Date.parse('2026-12-02T05:00:00Z')
    const snap = [{ key: 'a' }, { key: 'b' }, { key: 'c' }]
    const st = [{ todo_key: 'a', status: 'resolved' }, { todo_key: 'b', status: 'snoozed', snoozed_until: '2026-12-09T00:00:00Z' }]
    expect(sisaTugas(snap, st, now).map(t => t.key)).toEqual(['c'])
  })
  it('popup: jendela 09–19 WIB, sekali sehari, lalu tiap jam hanya bila ada yang mendesak', () => {
    const jam = (h) => Date.parse(`2026-12-02T${String(h - 7).padStart(2, '0')}:00:00Z`)   // jam WIB
    const biasa = [{ urgent: false }], desak = [{ urgent: true }]
    expect(jendelaBuka(jam(8))).toBe(false)
    expect(jendelaBuka(jam(9))).toBe(true)
    expect(jendelaBuka(jam(19))).toBe(false)
    expect(popupDue({ now: jam(10), tasks: biasa, seenDate: '' })).toBe(true)
    expect(popupDue({ now: jam(10), tasks: [], seenDate: '' })).toBe(false)
    expect(popupDue({ now: jam(12), tasks: biasa, seenDate: '2026-12-02', lastShownAt: jam(10) })).toBe(false)
    expect(popupDue({ now: jam(10) + 30 * 60000, tasks: desak, seenDate: '2026-12-02', lastShownAt: jam(10) })).toBe(false)
    expect(popupDue({ now: jam(11), tasks: desak, seenDate: '2026-12-02', lastShownAt: jam(10) })).toBe(true)
    expect(wibNow(jam(10)).date).toBe('2026-12-02')
  })
})

describe('Rekap per PIC', () => {
  const log = (o) => ({ id: o.id, todo_key: o.key, user_id: o.u, user_name: o.n || '', action: o.a, detail: o.d || '', tab: o.tab || 'iklan', created_at: o.at || '2026-12-01T04:00:00Z', check_result: o.c || '' })
  it('menghitung selesai/tunda/naik/terlewat per kategori, hasil, dan cek 7 hari', () => {
    const logs = [
      log({ id: 1, key: 'iklan:boros:v1:x', u: 'u1', n: 'a@contoh.com', a: 'selesai', d: 'dikerjakan', c: 'membaik' }),
      log({ id: 2, key: 'campaign:daftar:k1:-', u: 'u1', a: 'selesai', d: 'dikerjakan', tab: 'campaign' }),   // menunggu cek
      log({ id: 3, key: 'iklan:boost:v2:x', u: 'u1', a: 'tunda', d: 'belum_sempat' }),
      log({ id: 4, key: 'iklan:boost:v3:x', u: 'u2', n: 'b@contoh.com', a: 'naik', d: 'belum_sempat' }),
      log({ id: 5, key: 'campaign:keputusan:k2:x', u: 'u2', a: 'selesai', d: 'tidak_perlu', tab: 'campaign' }),
    ]
    const daftar = [
      { user_id: 'u1', day: '2026-12-01', tasks: [{ key: 'iklan:boros:v1:x', tab: 'iklan' }, { key: 'produk:batal:X:2026-11', tab: 'produk' }] },
      { user_id: 'u1', day: '2026-12-02', tasks: [{ key: 'produk:q3:Y:pdp:-', tab: 'produk' }] },      // hari ini: tak dihitung
      { user_id: 'u3', day: '2026-12-01', tasks: [{ key: 'iklan:boost:v3:x', tab: 'iklan' }] },        // ditangani u2
    ]
    const r = rekapPic(logs, daftar, new Map([['u3', 'c@contoh.com']]), '2026-12-02')
    const u1 = r.find(x => x.userId === 'u1')
    expect(u1).toMatchObject({ nama: 'a@contoh.com', hari: 2, selesai: 2, tunda: 1, naik: 0, terlewat: 1 })
    expect(u1.kategori.produk).toMatchObject({ selesai: 0, terlewat: 1 })
    expect(u1.hasil).toEqual({ dikerjakan: 2 })
    expect(u1.cek).toEqual({ membaik: 1, belum: 0, menunggu: 1, takTerukur: 0 })
    const u2 = r.find(x => x.userId === 'u2')
    expect(u2).toMatchObject({ naik: 1, selesai: 1, cek: { membaik: 0, belum: 0, menunggu: 0, takTerukur: 0 } })
    expect(r.find(x => x.userId === 'u3')).toMatchObject({ nama: 'c@contoh.com', hari: 1, terlewat: 0 })
  })
  it('riwayat terbaru dulu', () => {
    const r = riwayatRekap([log({ id: 1, at: '2026-12-01T01:00:00Z' }), log({ id: 2, at: '2026-12-01T09:00:00Z' })])
    expect(r.map(x => x.id)).toEqual([2, 1])
  })
})
