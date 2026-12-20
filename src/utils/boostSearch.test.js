import { describe, it, expect } from 'vitest'
import { siapkanCari, cocokCari } from './boostSearch'

describe('siapkanCari', () => {
  it('kosong → null (semua cocok)', () => {
    expect(siapkanCari('')).toBeNull()
    expect(siapkanCari('   ')).toBeNull()
    expect(cocokCari(siapkanCari(''), 'apa saja')).toBe(true)
  })
  it('@ dan # di depan diabaikan, huruf kecil', () => {
    expect(siapkanCari('@Zanii #ExoticBlue')).toEqual(['zanii', 'exoticblue'])
  })
  it('link TikTok → video ID saja', () => {
    expect(siapkanCari('https://www.tiktok.com/@zanii/video/7581234567890123456?is_from_webapp=1'))
      .toEqual(['7581234567890123456'])
  })
})

describe('cocokCari', () => {
  const baris = ['7581234567890123456', 'Ini mirip banget sih! #asterixsty', 'Zanii', '#DjqSTq4StCW2cWxpC']
  it('video ID penuh atau sebagian', () => {
    expect(cocokCari(siapkanCari('7581234567890123456'), ...baris)).toBe(true)
    expect(cocokCari(siapkanCari('0123456'), ...baris)).toBe(true)
  })
  it('nama kreator & judul', () => {
    expect(cocokCari(siapkanCari('@zanii'), ...baris)).toBe(true)
    expect(cocokCari(siapkanCari('mirip asterixsty'), ...baris)).toBe(true)
  })
  it('semua kata harus ketemu', () => {
    expect(cocokCari(siapkanCari('zanii noegraha'), ...baris)).toBe(false)
  })
  it('potongan kode spark', () => {
    expect(cocokCari(siapkanCari('djqstq4'), ...baris)).toBe(true)
  })
  it('kata tak menyambung antar kolom', () => {
    expect(cocokCari(['zanii#djq'], ...baris)).toBe(false)
  })
})
