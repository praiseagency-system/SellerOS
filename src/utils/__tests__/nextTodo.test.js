import { describe, it, expect } from 'vitest'
import { buildRecommendations } from '../gmvmaxRecommendations'
import {
  iklanTodos, campaignTodos, applyStates, sortTodos, countBySeverity, putuskanTunda,
  actionLogEntry, teksEskalasi, sidik, TUNDA_ESKALASI,
} from '../nextTodo'

// Semua data di sini rekaan — repo publik.
const NOW = Date.parse('2026-09-10T12:00:00')
const TH = { roasGood: 6, roasBad: 4, spendFloor: 50000 }
const vid = (o = {}) => ({
  videoId: o.id || 'v1', title: o.title || 'Video contoh', account: o.account || 'akun_contoh',
  delivery: o.delivery || 'DELIVERING', timePosted: '2026-09-01T00:00:00Z',
  lifetime: { cost: o.cost ?? 0, revenue: o.revenue ?? 0, orders: o.orders ?? 0, roas: o.roas ?? null, impressions: 500, clicks: 20, ctr: 0.04 },
  placements: o.placements || [],
})
const byKind = (todos, kind) => todos.filter(t => t.kind === kind)

describe('iklanTodos — dari kartu Aksi Hari Ini', () => {
  const videos = [
    vid({ id: 'boost1', cost: 20000, revenue: 200000, orders: 4, roas: 10 }),
    vid({ id: 'boros1', cost: 120000, revenue: 120000, orders: 2, roas: 1 }),
    vid({ id: 'izin1', delivery: 'AUTHORIZATION_NEEDED', revenue: 90000, roas: null }),
    vid({ id: 'exp1', revenue: 70000 }),
  ]
  const groups = buildRecommendations({
    videos, thresholds: TH, now: NOW,
    settings: [{ campaign_id: 'c9', campaign_name: 'Campaign contoh', operation_status: 'DISABLE', budget: 150000 }],
    sparkAuth: [{ item_id: 'exp1', video_text: 'Video habis', tiktok_name: 'akun_contoh', auth_end_time: '2026-09-01T00:00:00Z' }],
  })
  const todos = iklanTodos({ groups, videos })

  it('satu to-do per butir kartu, dengan severity yang sesuai', () => {
    expect(byKind(todos, 'boros')).toHaveLength(1)
    expect(byKind(todos, 'boros')[0].severity).toBe('critical')
    expect(byKind(todos, 'boost')[0].severity).toBe('growth')
    expect(byKind(todos, 'izin')[0].severity).toBe('warning')
    expect(byKind(todos, 'idle')[0].stake).toBe(150000)
  })
  it('nilai dipertaruhkan: cost untuk boros, omzet untuk boost/izin', () => {
    expect(byKind(todos, 'boros')[0].stake).toBe(120000)
    expect(byKind(todos, 'boost')[0].stake).toBe(200000)
    expect(byKind(todos, 'izin')[0].stake).toBe(90000)
  })
  it('otorisasi kedaluwarsa jadi SATU to-do borongan, omzet videonya dijumlah', () => {
    const exp = byKind(todos, 'spark-exp')
    expect(exp).toHaveLength(1)
    expect(exp[0].key).toBe('iklan:spark-exp:2026-09-01')
    expect(exp[0].stake).toBe(70000)
  })
  it('otorisasi video jempolan habis ≤7 hari → to-do per video; kritis bila ≤2 hari', () => {
    const vs = [vid({ id: 'jempol', cost: 100000, revenue: 900000, orders: 9, roas: 9 })]
    const g = buildRecommendations({ videos: vs, thresholds: TH, now: NOW,
      sparkAuth: [{ item_id: 'jempol', ad_auth_status: 'AUTHORIZED', tiktok_name: 'akun_contoh', auth_end_time: '2026-09-11T12:00:00Z' }] })
    const r = byKind(iklanTodos({ groups: g, videos: vs }), 'renew')
    expect(r).toHaveLength(1)
    expect(r[0].key).toBe('iklan:renew:jempol:2026-09-11')
    expect(r[0].severity).toBe('critical')
    expect(r[0].stake).toBe(900000)
    expect(r[0].link).toMatchObject({ page: 'gmv_boost', stage: 'terikat' })
  })
  it('kunci memuat kondisi pemicu: ember belanja berubah → kunci baru', () => {
    const k1 = byKind(todos, 'boros')[0].key
    const g2 = buildRecommendations({ videos: [vid({ id: 'boros1', cost: 900000, revenue: 900000, roas: 1 })], thresholds: TH, now: NOW })
    const k2 = byKind(iklanTodos({ groups: g2 }), 'boros')[0].key
    expect(k1).toMatch(/^iklan:boros:boros1:/)
    expect(k2).not.toBe(k1)
  })
  it('data tertinggal hanya muncul bila stale, dan kritis', () => {
    expect(byKind(iklanTodos({ freshness: { date: '2026-09-08', label: '8 Sep', behind: 2, stale: false } }), 'stale')).toHaveLength(0)
    const st = byKind(iklanTodos({ freshness: { date: '2026-09-05', label: '5 Sep', behind: 5, stale: true } }), 'stale')
    expect(st[0].severity).toBe('critical')
    expect(st[0].key).toBe('iklan:stale:2026-09-05')
  })
  it('kode spark Pikat terbuka diringkas jadi satu to-do; kunci = yang terbaru', () => {
    const t = iklanTodos({ pikatOpen: [
      { status: 'READY', first_seen_at: '2026-09-09T01:00:00Z' },
      { status: 'NEW', first_seen_at: '2026-09-10T01:00:00Z' },
      { status: 'FAILED', first_seen_at: '2026-09-02T01:00:00Z' },
    ] })
    const p = byKind(t, 'pikat')[0]
    expect(p.title).toMatch(/^3 kode spark/)
    expect(p.reason).toMatch(/1 siap diikat · 1 belum dipratinjau · 1 bermasalah/)
    expect(p.key).toBe('iklan:pikat:2026-09-10T01:00:00Z')
  })
  it('tanpa data → tanpa to-do', () => {
    expect(iklanTodos({})).toEqual([])
  })
})

// Produk rekaan: HPP 50 rb. Harga campaign 40 rb → pasti rugi.
const PRODUCT = { fees: { platform: 'tiktok' }, variations: [{ name: 'A', sku: 'A-1', hpp: '50000', jual: '149000' }, { name: 'B', sku: 'B-1', hpp: '10000', jual: '99000' }] }
const MAP = { p1: PRODUCT }
const camp = (o = {}) => ({
  id: o.id || 'k1', name: o.name || 'Campaign 9.9', platform: o.platform || 'tiktok',
  startDate: o.start || '2026-09-20', endDate: o.end || '2026-09-25',
  registrationDeadline: o.deadline || null, registration: o.registration || {},
  items: o.items || [{ productId: 'p1', varIdx: 1, price: '90000', name: 'B' }],
  approvals: o.approvals || {}, approvalLog: o.approvalLog || [],
})

describe('campaignTodos — dari Campaign Pricing', () => {
  it('sudah di-ACC belum didaftarkan → to-do daftar, kritis bila deadline ≤7 hari', () => {
    const c = camp({ deadline: '2026-09-12', approvals: { 'p1:1': { status: 'approved' } } })
    const t = byKind(campaignTodos({ campaigns: [c], productMap: MAP, now: NOW }), 'daftar')
    expect(t).toHaveLength(1)
    expect(t[0].severity).toBe('critical')
    expect(t[0].due).toBeGreaterThan(NOW)
    expect(t[0].key).toBe('campaign:daftar:k1:2026-09-12')
  })
  it('sudah didaftarkan / campaign selesai → tidak ada to-do', () => {
    const done = camp({ approvals: { 'p1:1': { status: 'approved' } }, registration: { status: 'done' } })
    const ended = camp({ id: 'k2', start: '2026-08-01', end: '2026-08-05', approvals: { 'p1:1': { status: 'approved' } } })
    expect(campaignTodos({ campaigns: [done, ended], productMap: MAP, now: NOW })).toEqual([])
  })
  it('keputusan client baru sejak terakhir dilihat; keputusan kita sendiri diabaikan', () => {
    const c = camp({ approvalLog: [
      { productId: 'p1:1', status: 'approved', by: 'client@contoh.com', byName: 'Client', at: '2026-09-10T10:00:00Z' },
      { productId: 'p1:1', status: 'approved', by: 'saya@contoh.com', at: '2026-09-10T11:00:00Z' },
    ] })
    const t = byKind(campaignTodos({ campaigns: [c], productMap: MAP, seenAt: '2026-09-09T00:00:00Z', selfEmail: 'saya@contoh.com', now: NOW }), 'keputusan')
    expect(t).toHaveLength(1)
    expect(t[0].key).toBe('campaign:keputusan:k1:2026-09-10T10:00:00Z')
    expect(t[0].reason).toMatch(/^Client menyetujui 1 SKU/)
    // Sudah dilihat sesudahnya → hilang.
    expect(byKind(campaignTodos({ campaigns: [c], productMap: MAP, seenAt: '2026-09-10T10:30:00Z', selfEmail: 'saya@contoh.com', now: NOW }), 'keputusan')).toHaveLength(0)
  })
  it('margin negatif → to-do rugi; kunci ikut berubah bila harganya diubah', () => {
    const c = camp({ items: [{ productId: 'p1', varIdx: 0, price: '40000', name: 'A' }, { productId: 'p1', varIdx: 1, price: '90000', name: 'B' }] })
    const [r] = byKind(campaignTodos({ campaigns: [c], productMap: MAP, now: NOW }), 'rugi')
    expect(r.severity).toBe('warning')
    expect(r.stake).toBeGreaterThan(10000)
    expect(r.reason).toMatch(/^1 varian bermargin negatif/)
    const c2 = camp({ items: [{ productId: 'p1', varIdx: 0, price: '42000', name: 'A' }] })
    expect(byKind(campaignTodos({ campaigns: [c2], productMap: MAP, now: NOW }), 'rugi')[0].key).not.toBe(r.key)
    // Harga dibetulkan → to-do lenyap.
    const ok = camp({ items: [{ productId: 'p1', varIdx: 0, price: '149000', name: 'A' }] })
    expect(byKind(campaignTodos({ campaigns: [ok], productMap: MAP, now: NOW }), 'rugi')).toHaveLength(0)
  })
  it('varian rugi yang sudah disetujui client → kritis; varian dikecualikan tak dihitung', () => {
    const c = camp({ items: [{ productId: 'p1', varIdx: 0, price: '40000' }], approvals: { 'p1:0': { status: 'approved' } } })
    expect(byKind(campaignTodos({ campaigns: [c], productMap: MAP, now: NOW }), 'rugi')[0].severity).toBe('critical')
    const ex = camp({ items: [{ productId: 'p1', varIdx: 0, price: '40000', excluded: true }] })
    expect(byKind(campaignTodos({ campaigns: [ex], productMap: MAP, now: NOW }), 'rugi')).toHaveLength(0)
  })
})

describe('keadaan tersimpan', () => {
  const t = (key, severity = 'warning', extra = {}) => ({ key, severity, stake: 0, ...extra })
  it('selesai disembunyikan; tunda disembunyikan sampai lewat; naik tetap tampil', () => {
    const todos = [t('a'), t('b'), t('c'), t('d'), t('e')]
    const states = [
      { todo_key: 'a', status: 'resolved' },
      { todo_key: 'b', status: 'snoozed', snoozed_until: '2026-09-15T00:00:00Z', snooze_count: 1 },
      { todo_key: 'c', status: 'snoozed', snoozed_until: '2026-09-01T00:00:00Z', snooze_count: 2 },
      { todo_key: 'd', status: 'active', escalated_at: '2026-09-09T00:00:00Z', snooze_count: 3, snoozed_by_name: 'Admin Toko', snooze_reason: 'belum_sempat' },
    ]
    const out = applyStates(todos, states, NOW)
    expect(out.map(x => x.key)).toEqual(['c', 'd', 'e'])
    expect(out[0].snoozeCount).toBe(2)
    expect(teksEskalasi(out[1].escalated)).toBe('Ditunda 3× oleh Admin Toko (Belum sempat) — naik ke Owner')
  })
  it('urutan: severity, lalu yang naik, lalu deadline, lalu nilai', () => {
    const list = sortTodos([
      t('g', 'growth', { stake: 9e9 }),
      t('w1', 'warning', { stake: 100 }),
      t('w2', 'warning', { stake: 500 }),
      t('w3', 'warning', { due: NOW + 86400000 }),
      t('w4', 'warning', { escalated: { count: 3 } }),
      t('c', 'critical'),
    ])
    expect(list.map(x => x.key)).toEqual(['c', 'w4', 'w3', 'w2', 'w1', 'g'])
    expect(countBySeverity(list)).toEqual({ critical: 1, warning: 4, growth: 1, escalated: 1 })
  })
})

describe('aturan tunda (cermin RPC todo_act)', () => {
  it('tunda ke-3 oleh non-owner naik; owner tak pernah naik', () => {
    expect(putuskanTunda(null, false)).toBe('snooze')
    expect(putuskanTunda({ snooze_count: TUNDA_ESKALASI - 2 }, false)).toBe('snooze')
    expect(putuskanTunda({ snooze_count: TUNDA_ESKALASI - 1 }, false)).toBe('escalate')
    expect(putuskanTunda({ snooze_count: 5 }, true)).toBe('snooze')
  })
  it('sudah naik: hanya owner yang boleh menunda', () => {
    expect(putuskanTunda({ snooze_count: 3, escalated_at: 'x' }, false)).toBe('forbidden')
    expect(putuskanTunda({ snooze_count: 3, escalated_at: 'x' }, true)).toBe('snooze')
  })
})

describe('Log Optimasi', () => {
  it('to-do iklan per video dicatat dengan video & hasilnya; to-do campaign tidak', () => {
    const e = actionLogEntry({ tab: 'iklan', title: 'Hentikan video boros: Video contoh', videoId: 'v1', account: 'akun_contoh', roas: 1.2 }, 'dikerjakan')
    expect(e).toMatchObject({ videoId: 'v1', videoTitle: 'Video contoh', actionTag: 'Next To-do', roas: 1.2 })
    expect(e.body).toBe('Hentikan video boros: Video contoh — Sudah dikerjakan')
    expect(actionLogEntry({ tab: 'campaign', title: 'x' }, 'dikerjakan')).toBeNull()
  })
  it('sidik stabil & pendek', () => {
    expect(sidik('a|b')).toBe(sidik('a|b'))
    expect(sidik('a|b')).not.toBe(sidik('a|c'))
    expect(sidik('x'.repeat(5000)).length).toBeLessThan(10)
  })
})
