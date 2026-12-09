import { describe, it, expect } from 'vitest'
import { computeMonthly, computeStore } from '../storeAnalytics'

// Satu baris per hari, GMV `perDay`, untuk hari 1..days di bulan y-m.
const month = (y, m, days, perDay, startId = 0) =>
  Array.from({ length: days }, (_, i) => ({
    ok: true, t: new Date(y, m - 1, i + 1, 12).getTime(), r: perDay, q: 1,
    o: `o${startId + i}`, b: `b${startId + i}`, w: 1, day: 0, hr: 12, p: 'P', pr: 'X', ci: 'Y', pay: 'COD',
  }))

describe('computeMonthly', () => {
  it('flags a weak month and fills gaps between months', () => {
    const lines = [
      ...month(2026, 1, 31, 100, 0),
      ...month(2026, 2, 28, 100, 100),
      // Maret kosong
      ...month(2026, 4, 30, 50, 200),   // GMV/hari separuh → di bawah median
    ]
    const rows = computeMonthly(lines)
    expect(rows.map(r => r.month)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04'])
    expect(rows[2].status).toBe('empty')
    expect(rows[3].status).toBe('low')
    // median GMV/hari bulan penuh = 100 → Jan tepat di patokan
    expect(rows[0].status).toBe('normal')
    expect(rows[3].vsMedian).toBeCloseTo(-50)
    // Tidak membandingkan melewati bulan kosong
    expect(rows[3].growthGmv).toBeNull()
    expect(rows[1].growthGmv).toBeCloseTo(((2800 - 3100) / 3100) * 100)
  })

  it('judges a partial month by GMV per day, not total', () => {
    const lines = [
      ...month(2026, 10, 31, 100, 0),
      ...month(2026, 11, 30, 100, 100),
      ...month(2026, 12, 9, 100, 200),  // bulan berjalan, baru 9 hari
    ]
    const rows = computeMonthly(lines)
    const dec = rows.at(-1)
    expect(dec.partial).toBe(true)
    expect(dec.status).toBe('normal')
    // Median hanya dari bulan penuh (jumlah genap → tengah dua nilai)
    expect(rows.medianGmv).toBeCloseTo((3100 + 3000) / 2)
    expect(rows.medianPerDay).toBeCloseTo(100)
  })

  it('keeps a peak month from dragging ordinary months into "low"', () => {
    const lines = [
      ...month(2026, 1, 31, 100, 0),
      ...month(2026, 2, 28, 300, 100),  // bulan puncak (kampanye)
      ...month(2026, 3, 31, 100, 200),
      ...month(2026, 4, 30, 100, 300),
    ]
    const rows = computeMonthly(lines)
    // Rata-rata akan 150/hari dan mencap bulan 100/hari sebagai -33%; median tetap 100.
    expect(rows.medianPerDay).toBeCloseTo(100)
    expect(rows.map(r => r.status)).toEqual(['normal', 'high', 'normal', 'normal'])
  })

  it('is exposed on computeStore', () => {
    const s = computeStore([...month(2026, 1, 31, 100, 0), ...month(2026, 2, 28, 100, 100)])
    expect(s.monthly).toHaveLength(2)
  })
})
