import { describe, it, expect } from 'vitest'
import PptxGenJS from 'pptxgenjs'
import JSZip from 'jszip'
import { buildReportDeck, deckFileName } from '../reportPpt'
import { buildAdsSnapshot, buildStoreMonthlySnapshot, buildCampaignSnapshot, DEFAULT_SHOW } from '../reportSnapshot'

// Data rekaan — bukan data toko nyata.
const cr = (date, videoId, cost, revenue, acct) => ({
  creativeType: 'Video', videoId, videoTitle: `Video ${videoId} 🔥`, tiktokAccount: acct,
  cost, grossRevenue: revenue, skuOrders: 1, impressions: 100, clicks: 5,
  campaignName: 'C', campaignId: 'c1', productId: 'P1', snapshotDate: date, period: date.slice(0, 7),
})
const ads = buildAdsSnapshot({
  brandName: 'Toko Contoh', start: '2026-10-01', end: '2026-10-14',
  rows: [cr('2026-10-01', 'v1', 100000, 900000, 'kreator_satu'), cr('2026-10-09', 'v2', 200000, 100000, 'kreator_dua')],
  prevRows: [cr('2026-09-25', 'v1', 100000, 500000, 'kreator_satu')],
})
const at = (iso) => new Date(`${iso}T12:00:00`).getTime()
const ln = (iso, o, r) => ({ t: at(iso), w: Math.min(4, Math.ceil(+iso.slice(8) / 7)), o, r, q: 1, ok: true, p: 'Produk A', k: 'A', b: o, src: 'shopee', day: 1, hr: 9 })
const store = buildStoreMonthlySnapshot({ brandName: 'Toko Contoh', month: '2026-10', lines: [ln('2026-10-02', 'a', 100000), ln('2026-10-20', 'b', 50000)] })

async function slidesOf(pptx) {
  const zip = await JSZip.loadAsync(await pptx.write({ outputType: 'nodebuffer' }))
  const names = Object.keys(zip.files).filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0])
  return Promise.all(names.map(n => zip.file(n).async('string')))
}

describe('buildReportDeck', () => {
  it('report iklan: cover + 7 slide isi + penutup; teks tim & akun kreator masuk', async () => {
    const pptx = buildReportDeck(PptxGenJS, { name: 'Iklan', report_type: 'ads_gmvmax', snapshot: ads, show: DEFAULT_SHOW },
      { summary: 'Ringkasan uji.', insights: '• satu\n• dua', plan: '• rencana' })
    const xml = await slidesOf(pptx)
    expect(xml).toHaveLength(9)
    const all = xml.join('\n')
    expect(all).toContain('Toko Contoh')
    expect(all).toContain('Ringkasan uji.')
    expect(all).toContain('@kreator_satu')
    expect(all).toContain('rencana')
  })

  it('halaman yang dimatikan tidak dibuat; nilai kosong = "Data tidak tersedia"', async () => {
    const show = { ...DEFAULT_SHOW, iklan: false, tim: false, tren: false }
    const xml = await slidesOf(buildReportDeck(PptxGenJS, { name: 'Toko', report_type: 'store_monthly', snapshot: store, show }, {}))
    // cover + ringkasan + hasil + produk + hal penting/rencana + penutup
    expect(xml).toHaveLength(6)
    const all = xml.join('\n')
    expect(all).toContain('Data tidak tersedia')
    expect(all).not.toContain('>Iklan<')
    expect(all).toContain('Ringkasan belum diisi tim.')
  })

  it('nama file aman', () => {
    expect(deckFileName('Iklan GMV Max · 1/26 Okt: "uji"')).toBe('Iklan GMV Max · 1-26 Okt- -uji-.pptx')
  })
})

describe('buildReportDeck · campaign', () => {
  it('cover memakai nama campaign; tabel varian memuat harga aktual', async () => {
    const camp = { name: 'Campaign Uji', periods: [{ start: '2026-10-02', end: '2026-10-20' }], items: [{ productId: 'x', varIdx: 0, sku: 'A', name: 'Varian A', price: '90000' }] }
    const snap = buildCampaignSnapshot({ brandName: 'Toko Contoh', campaign: camp, lines: [ln('2026-10-02', 'a', 100000), ln('2026-09-20', 'b', 50000)] })
    const xml = (await slidesOf(buildReportDeck(PptxGenJS, { name: 'Campaign', report_type: 'campaign', snapshot: snap, show: DEFAULT_SHOW }, {}))).join('\n')
    expect(xml).toContain('Campaign Uji')
    expect(xml).toContain('Harga aktual')
    expect(xml).toContain('Varian A')
  })
})
