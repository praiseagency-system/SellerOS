import { describe, it, expect, vi } from 'vitest'

// storeDataset.js mengimpor klien Supabase, yang langsung membuat koneksi
// realtime saat dimuat. CI memakai Node 20 tanpa WebSocket bawaan → seluruh
// suite crash sebelum tes jalan. Tes ini hanya menguji fungsi murni, jadi
// klien di-mock (pola sama dengan gmvmaxCampaignDaily.test.js).
vi.mock('../lib/supabase', () => ({ supabase: {} }))

import { inBatches, isTimeout } from './storeDataset'
import { cachedLines, putLines, pruneFiles, evictFile, clearStoreCache, __setStoreCacheBackend } from './storeCache'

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

// ── Cache per file (storeCache.js) ──────────────────────────────────────────

function memBackend() {
  const m = new Map()
  return { m, get: async k => m.get(k), put: async (k, v) => { m.set(k, v) }, del: async k => { m.delete(k) }, keys: async () => [...m.keys()], clear: async () => m.clear() }
}

describe('cache data toko per file', () => {
  const meta = { file_name: 'okt-shopee.xlsx', saved_at: '2026-11-01T00:00:00Z', count: 2 }
  it('kena bila saved_at & count sama; basi bila file diunggah ulang', async () => {
    __setStoreCacheBackend(memBackend())
    await putLines('ws1', meta, [{ o: 'a' }, { o: 'b' }])
    expect(await cachedLines('ws1', meta)).toHaveLength(2)
    expect(await cachedLines('ws1', { ...meta, saved_at: '2026-11-05T00:00:00Z' })).toBeNull()
    expect(await cachedLines('ws1', { ...meta, count: 3 })).toBeNull()
    expect(await cachedLines('ws2', meta)).toBeNull() // workspace lain tak berbagi cache
  })
  it('file yang hilang di server dibuang; evict & clear', async () => {
    const b = memBackend(); __setStoreCacheBackend(b)
    await putLines('ws1', meta, [])
    await putLines('ws1', { ...meta, file_name: 'lama.xlsx' }, [])
    await putLines('ws2', meta, [])
    await pruneFiles('ws1', ['okt-shopee.xlsx'])
    expect([...b.m.keys()].sort()).toEqual(['ws1|okt-shopee.xlsx', 'ws2|okt-shopee.xlsx'])
    await evictFile('ws1', 'okt-shopee.xlsx')
    expect([...b.m.keys()]).toEqual(['ws2|okt-shopee.xlsx'])
    await clearStoreCache()
    expect(b.m.size).toBe(0)
  })
  it('backend rusak → gagal diam (jatuh ke unduhan biasa)', async () => {
    const boom = async () => { throw new Error('kuota penuh') }
    __setStoreCacheBackend({ get: boom, put: boom, del: boom, keys: boom, clear: boom })
    expect(await cachedLines('ws1', meta)).toBeNull()
    await expect(putLines('ws1', meta, [])).resolves.toBeUndefined()
    await expect(clearStoreCache()).resolves.toBeUndefined()
  })
})
