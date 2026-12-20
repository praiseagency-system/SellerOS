import { describe, it, expect } from 'vitest'
import { fmtRpRingkas, fmtAngka, fmtRp, fmtPersen, deltaInfo, KOSONG, MINUS, fmtDesimal, fmtRoas, fmtPp, fmtPersenTanda } from '../format'

describe('fmtRpRingkas', () => {
  it('meringkas per satuan gaya Pikat dengan koma desimal', () => {
    expect(fmtRpRingkas(950)).toBe('Rp 950')
    expect(fmtRpRingkas(456_700)).toBe('Rp 457 rb')
    expect(fmtRpRingkas(12_340_000)).toBe('Rp 12,3 Jt')
    expect(fmtRpRingkas(456_789_012)).toBe('Rp 456,8 Jt')
    expect(fmtRpRingkas(3_210_987_654)).toBe('Rp 3,2 M')
  })

  it('naik satuan di titik pembulatan, bukan di angka bulat', () => {
    expect(fmtRpRingkas(999_499)).toBe('Rp 999 rb')
    expect(fmtRpRingkas(999_600)).toBe('Rp 1,0 Jt')
    expect(fmtRpRingkas(999_940_000)).toBe('Rp 999,9 Jt')
    expect(fmtRpRingkas(999_960_000)).toBe('Rp 1,0 M')
  })

  it('menangani negatif, nol, dan nilai kosong', () => {
    expect(fmtRpRingkas(-2_340_000)).toBe(`${MINUS}Rp 2,3 Jt`)
    expect(fmtRpRingkas(0)).toBe('Rp 0')
    expect(fmtRpRingkas(null)).toBe(KOSONG)
    expect(fmtRpRingkas(undefined)).toBe(KOSONG)
    expect(fmtRpRingkas(NaN)).toBe(KOSONG)
  })
})

describe('fmtAngka / fmtRp / fmtPersen', () => {
  it('memformat gaya Indonesia', () => {
    expect(fmtAngka(4226.4)).toBe('4.226')
    expect(fmtRp(1_234_567)).toBe('Rp 1.234.567')
    expect(fmtRp(-500)).toBe(`${MINUS}Rp 500`)
    expect(fmtPersen(15.12)).toBe('15,1%')
    expect(fmtPersen(663, 0)).toBe('663%')
    expect(fmtAngka(null)).toBe(KOSONG)
    expect(fmtPersen(undefined)).toBe(KOSONG)
  })
})

describe('deltaInfo', () => {
  it('naik = baik secara default', () => {
    expect(deltaInfo(120, 100)).toEqual({ arah: 'naik', selisih: 20, persen: 20, baik: true })
    expect(deltaInfo(80, 100)).toMatchObject({ arah: 'turun', selisih: 20, persen: 20, baik: false })
  })

  it('goodDown membalik warna untuk metrik biaya', () => {
    expect(deltaInfo(80, 100, { goodDown: true }).baik).toBe(true)
    expect(deltaInfo(120, 100, { goodDown: true }).baik).toBe(false)
  })

  it('prev 0 → persen null; sama → arah sama; nilai kosong → null', () => {
    expect(deltaInfo(50, 0)).toMatchObject({ arah: 'naik', persen: null })
    expect(deltaInfo(7, 7).arah).toBe('sama')
    expect(deltaInfo(null, 7)).toBeNull()
    expect(deltaInfo(7, undefined)).toBeNull()
  })
})

describe('fmtDesimal / fmtRoas / fmtPp / fmtPersenTanda', () => {
  it('memakai koma desimal, titik ribuan, dan minus tipografis', () => {
    expect(fmtDesimal(2.5, 2)).toBe('2,50')
    expect(fmtDesimal(1234.56, 1)).toBe('1.234,6')
    expect(fmtDesimal(-1.25, 1)).toBe(`${MINUS}1,3`)
    expect(fmtRoas(3.256)).toBe('3,26×')
    expect(fmtPp(0.25)).toBe('+0,25 pp')
    expect(fmtPp(-1.5, 1)).toBe(`${MINUS}1,5 pp`)
    expect(fmtPp(0)).toBe('0,00 pp')
    expect(fmtPersenTanda(12.34)).toBe('+12,3%')
    expect(fmtPersenTanda(-5)).toBe(`${MINUS}5,0%`)
    expect(fmtRoas(null)).toBe(KOSONG)
    expect(fmtPp(undefined)).toBe(KOSONG)
  })
})
