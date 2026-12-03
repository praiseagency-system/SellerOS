import { describe, it, expect } from 'vitest'
import { buildDrafts } from '../reportDrafts'
import { buildStoreMonthlySnapshot, buildAdsSnapshot, buildCampaignSnapshot } from '../reportSnapshot'

// Data rekaan — bukan data toko nyata.
const at = (iso) => new Date(`${iso}T12:00:00`).getTime()
const ln = (iso, o, r, x = {}) => ({ t: at(iso), w: Math.min(4, Math.ceil(+iso.slice(8) / 7)), o, r, q: 1, ok: true, p: 'Produk A', k: 'SKU-A', b: o, src: 'shopee', day: 1, hr: 9, ...x })
const lines = [
  ln('2026-10-02', 'a', 500000), ln('2026-10-09', 'b', 100000, { src: 'tiktok', p: 'Produk B', k: 'SKU-B' }),
  ln('2026-10-12', 'c', 50000, { ok: false }),
  ln('2026-09-03', 'p', 900000), ln('2026-09-10', 'q', 100000, { src: 'tiktok', p: 'Produk B', k: 'SKU-B' }),
]
const cr = (date, videoId, cost, revenue, acct) => ({ creativeType: 'Video', videoId, videoTitle: `Video ${videoId}`, tiktokAccount: acct, cost, grossRevenue: revenue, skuOrders: 1, impressions: 100, clicks: 5, campaignName: 'C', campaignId: 'c1', productId: 'P1', snapshotDate: date, period: '2026-10' })

describe('buildDrafts', () => {
  it('toko: ringkasan menyebut GMV, pembanding & pembatalan; aturan turun/konsentrasi/batal jalan', () => {
    const s = buildStoreMonthlySnapshot({ brandName: 'Toko Contoh', month: '2026-10', lines })
    const d = buildDrafts(s)
    expect(d.summary).toContain('Rp 600.000')
    expect(d.summary).toContain('turun 40%')
    expect(d.insights).toMatch(/Performa menurun/)
    expect(d.insights).toMatch(/terkonsentrasi/)
    expect(d.insights).toMatch(/Pembatalan/)
    expect(d.plan.split('\n').every(l => l.startsWith('• '))).toBe(true)
    expect(d.plan).toMatch(/pembatalan/)
  })
  it('tanpa pembanding: tak ada klaim naik/turun', () => {
    const s = buildStoreMonthlySnapshot({ month: '2026-10', lines: lines.slice(0, 3) })
    const d = buildDrafts(s)
    expect(d.summary).not.toMatch(/naik|turun/)
  })
  it('iklan: video boros & terbaik masuk hal penting dan rencana', () => {
    const s = buildAdsSnapshot({ brandName: 'Toko Contoh', start: '2026-10-01', end: '2026-10-07',
      rows: [cr('2026-10-01', 'v1', 100000, 900000, 'kreator_satu'), cr('2026-10-02', 'v2', 300000, 100000, 'kreator_dua')],
      prevRows: [cr('2026-09-28', 'v1', 100000, 500000, 'kreator_satu')] })
    const d = buildDrafts(s)
    expect(d.summary).toMatch(/ROAS 2,5x/)
    expect(d.insights).toMatch(/1 video boros/)
    expect(d.plan).toMatch(/exclude/)
    expect(d.plan).toMatch(/@kreator_satu/)
  })
  it('campaign: uplift vs sebelum campaign & varian tak terjual', () => {
    const camp = { name: 'Gajian', periods: [{ start: '2026-10-09', end: '2026-10-10' }],
      items: [{ productId: 'x', varIdx: 0, sku: 'SKU-B', name: 'Produk B', price: '90000' }, { productId: 'x', varIdx: 1, sku: 'SKU-Z', name: 'Produk Z', price: '1' }] }
    const s = buildCampaignSnapshot({ campaign: camp, lines: [...lines, ln('2026-10-07', 'z', 50000, { k: 'SKU-B' })] })
    const d = buildDrafts(s)
    expect(d.summary).toMatch(/Campaign Gajian/)
    expect(d.summary).toMatch(/naik 100%/)
    expect(d.insights).toMatch(/1 dari 2 varian campaign tidak terjual/)
  })
  it('snapshot kosong aman', () => {
    expect(buildDrafts(null)).toEqual({ summary: '', insights: '', plan: '' })
  })
})

describe('buildDrafts · Spark Binding', () => {
  it('ikatan Spark di Log Optimasi disebut di hal penting', () => {
    const s = buildAdsSnapshot({ start: '2026-10-01', end: '2026-10-07',
      rows: [cr('2026-10-01', 'v1', 100000, 900000, 'kreator_satu')], prevRows: [],
      actionLog: [{ created_at: '2026-10-02T03:00:00Z', snapshot_date: '2026-10-02', action_tag: 'SPARK_BIND' }, { created_at: '2026-10-03T03:00:00Z', snapshot_date: '2026-10-03', action_tag: 'SPARK_BIND' }] })
    expect(buildDrafts(s).insights).toMatch(/2 video diikat ke GMV Max lewat Spark Binding/)
  })
})
