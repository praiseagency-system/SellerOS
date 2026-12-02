import { describe, it, expect, vi } from 'vitest'

// storeDataset.js mengimpor klien Supabase, yang langsung membuat koneksi
// realtime saat dimuat. CI memakai Node 20 tanpa WebSocket bawaan → seluruh
// suite crash sebelum tes jalan. Tes ini hanya menguji fungsi murni, jadi
// klien di-mock (pola sama dengan gmvmaxCampaignDaily.test.js).
vi.mock('../lib/supabase', () => ({ supabase: {} }))

import { inBatches, isTimeout } from './storeDataset'

describe('pemuatan data toko', () => {
  it('inBatches: paling banyak n sekaligus, urutan hasil = urutan masukan', async () => {
    let jalan = 0, puncak = 0
    const out = await inBatches([30, 5, 20, 1, 10], 2, async (ms, i) => {
      jalan++; puncak = Math.max(puncak, jalan)
      await new Promise(r => setTimeout(r, ms)); jalan--
      return i
    })
    expect(out).toEqual([0, 1, 2, 3, 4])
    expect(puncak).toBe(2)
  })
  it('isTimeout mengenali 57014 & pesan batas waktu statement', () => {
    expect(isTimeout({ code: '57014' })).toBe(true)
    expect(isTimeout({ message: 'canceling statement due to statement timeout' })).toBe(true)
    expect(isTimeout({ code: '42501', message: 'permission denied' })).toBe(false)
  })
})
