import { describe, it, expect } from 'vitest'
import { buildNarrativePrompt, parseNarrativeJson, compactSnapshot, allowedHandles, stripUnknownMentions } from '../reportNarrative'
import { buildAdsSnapshot, buildStoreMonthlySnapshot } from '../reportSnapshot'

// Data rekaan — bukan data toko nyata.
const cr = (date, videoId, cost, revenue, acct) => ({
  creativeType: 'Video', videoId, videoTitle: `Video ${videoId}`, tiktokAccount: acct,
  cost, grossRevenue: revenue, skuOrders: 1, impressions: 100, clicks: 5,
  campaignName: 'C', campaignId: 'c1', productId: 'P1', snapshotDate: date, period: date.slice(0, 7),
})
const ads = buildAdsSnapshot({
  brandName: 'Toko Contoh', start: '2026-10-01', end: '2026-10-07',
  rows: [cr('2026-10-01', 'v1', 100000, 900000, 'kreator_satu'), cr('2026-10-02', 'v2', 200000, 100000, 'Toko Contoh Resmi')],
  prevRows: [cr('2026-09-28', 'v1', 100000, 500000, 'kreator_satu')],
})

describe('compactSnapshot & prompt', () => {
  it('angka dibulatkan ke Rp juta; null tetap null', () => {
    const c = compactSnapshot(ads)
    expect(c.kpi.revenue_juta).toBe(1)
    expect(c.kpi.revenue_lalu_juta).toBe(0.5)
    expect(c.kpi.roas).toBeCloseTo(3.3, 1)
    expect(c.laba_rugi.margin.ini_juta).toBeNull()
    expect(c.iklan.video_terbaik[0].kreator).toBe('@kreator_satu')
  })
  it('prompt memuat DATA & aturan, tanpa angka mentah besar', () => {
    const p = buildNarrativePrompt(ads)
    expect(p).toContain('Toko Contoh')
    expect(p).toContain('"summary"')
    expect(p).toContain('null = data tidak tersedia')
    expect(p).not.toContain('1000000')
  })
  it('report toko tanpa iklan tidak punya bagian iklan', () => {
    const s = buildStoreMonthlySnapshot({ month: '2026-10', lines: [] })
    expect(compactSnapshot(s).iklan).toBeUndefined()
  })
})

describe('stripUnknownMentions', () => {
  const allowed = allowedHandles(ads)
  it('akun di snapshot dipertahankan — termasuk nama tampilan berspasi', () => {
    expect(stripUnknownMentions('Naikkan @kreator_satu dan @Toko Contoh Resmi.', allowed))
      .toBe('Naikkan @kreator_satu dan @Toko Contoh Resmi.')
  })
  it('akun karangan diganti penanda; email tidak disentuh', () => {
    expect(stripUnknownMentions('• Ajak @kreator_palsu (kontak tim@contoh.com)', allowed))
      .toBe('• Ajak (kreator di luar data) (kontak tim@contoh.com)')
  })
  it('awalan akun yang sah tapi lebih panjang tetap dianggap karangan', () => {
    expect(stripUnknownMentions('@kreator_satu99', allowed)).toBe('(kreator di luar data)')
  })
})

describe('parseNarrativeJson', () => {
  it('membaca JSON di dalam teks, merapikan bullet & markdown', () => {
    const out = parseNarrativeJson('Berikut:\n```json\n{"summary":"**Omzet** naik.","insights":"- satu\\n* dua","plan":"• @kreator_palsu dibina"}\n```', ads)
    expect(out.summary).toBe('Omzet naik.')
    expect(out.insights).toBe('• satu\n• dua')
    expect(out.plan).toBe('• (kreator di luar data) dibina')
  })
  it('null bila tak ada JSON / semua kosong', () => {
    expect(parseNarrativeJson('maaf', ads)).toBeNull()
    expect(parseNarrativeJson('{"summary":"","insights":3}', ads)).toBeNull()
    expect(parseNarrativeJson('{rusak', ads)).toBeNull()
  })
})
