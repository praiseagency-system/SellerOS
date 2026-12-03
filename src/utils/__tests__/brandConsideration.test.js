import { describe, it, expect } from 'vitest'
import { brandCandidates, engagementOf, median } from '../brandConsideration'

// Data rekaan.
const v = (id, o = {}) => ({
  videoId: id, title: `Video ${id}`, account: 'akun_contoh',
  lifetime: { impressions: o.imp ?? 5000, ctr: o.ctr ?? 0.02, revenue: o.rev ?? 0, roas: o.roas ?? null, funnel: { vr6s: o.v6 ?? 10, vr100: o.v100 ?? 3 } },
})

describe('brandCandidates', () => {
  const vids = [
    v('kuat', { v6: 25, v100: 8, ctr: 0.04 }),          // jauh di atas median, belum menjual
    v('rata1'), v('rata2'), v('rata3'),
    v('ctrSaja', { v6: 9, v100: 2.5, ctr: 0.2 }),       // CTR tinggi tapi tontonan biasa → bukan kandidat
    v('sepi', { imp: 200, v6: 60, v100: 30 }),           // tayangan terlalu sedikit
    v('laku', { v6: 22, v100: 7, rev: 500000, roas: 8 }),
  ]
  const r = brandCandidates(vids, { thresholds: { roasBad: 4 } })

  it('hanya video bertayangan cukup yang kuat DITONTON; diurut skor', () => {
    expect(r.pool).toBe(6)
    expect(r.items.map(x => x.video.videoId)).toEqual(['kuat', 'laku'])
  })
  it('alasan menyebut sinyal terkuat dibanding median', () => {
    expect(r.items[0].reasons[0]).toMatch(/ditonton habis|bertahan 6 detik/)
    expect(r.items[0].reasons[0]).toMatch(/× median$/)
  })
  it('menandai mana yang sudah menjual', () => {
    expect(r.items.find(x => x.video.videoId === 'laku').selling).toBe(true)
    expect(r.items.find(x => x.video.videoId === 'kuat').selling).toBe(false)
  })
  it('ER organik Pikat ikut dihitung bila ada', () => {
    const er = new Map([['rata1', 0.5], ['rata2', 0.05], ['rata3', 0.05], ['kuat', 0.05], ['laku', 0.05], ['ctrSaja', 0.05]])
    const r2 = brandCandidates(vids, { erByVideo: er })
    expect(r2.medians.er).toBe(0.05)
    expect(r2.items.find(x => x.video.videoId === 'kuat').er).toBe(0.05)
  })
  it('tanpa data aman', () => {
    expect(brandCandidates([])).toMatchObject({ items: [], total: 0, pool: 0 })
  })
})

describe('helper', () => {
  it('engagementOf & median', () => {
    expect(engagementOf({ views: 1000, likes: 40, comments: 5, shares: 5 })).toBe(0.05)
    expect(engagementOf({ views: 0 })).toBeNull()
    expect(median([3, 1, null, 2])).toBe(2)
    expect(median([])).toBeNull()
  })
})
