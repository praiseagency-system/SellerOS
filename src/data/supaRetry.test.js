import { describe, it, expect, vi } from 'vitest'
import { bacaUlang } from './supaRetry'

const cepat = { sleep: async () => {} }
const timeout = { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' }, status: 500 }

describe('bacaUlang', () => {
  it('batas waktu database diulang dengan query baru sampai berhasil', async () => {
    const q = vi.fn().mockResolvedValueOnce(timeout).mockResolvedValueOnce({ data: [1], error: null, status: 200 })
    expect(await bacaUlang(q, cepat)).toEqual([1])
    expect(q).toHaveBeenCalledTimes(2)
  })
  it('tetap gagal → melempar (tak pernah jadi daftar kosong)', async () => {
    const q = vi.fn().mockResolvedValue(timeout)
    await expect(bacaUlang(q, cepat)).rejects.toMatchObject({ code: '57014' })
    expect(q).toHaveBeenCalledTimes(3)
  })
  it('jaringan putus (status 0) diulang; galat klien tidak', async () => {
    const putus = vi.fn().mockResolvedValue({ data: null, error: { message: 'TypeError: Failed to fetch' }, status: 0 })
    await expect(bacaUlang(putus, cepat)).rejects.toThrow('Failed to fetch')
    expect(putus).toHaveBeenCalledTimes(3)
    const tolak = vi.fn().mockResolvedValue({ data: null, error: { code: '42501', message: 'permission denied' }, status: 403 })
    await expect(bacaUlang(tolak, cepat)).rejects.toMatchObject({ code: '42501' })
    expect(tolak).toHaveBeenCalledTimes(1)
  })
})
