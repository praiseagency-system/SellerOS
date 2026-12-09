import { describe, it, expect } from 'vitest'
import { withRetry, isTransientNetError, isRetryableStatus } from '../netRetry'

const noSleep = { sleep: async () => {} }
const econnreset = () => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } })

describe('isTransientNetError', () => {
  it('mengenali galat jaringan undici & timeout', () => {
    expect(isTransientNetError(econnreset())).toBe(true)
    expect(isTransientNetError(new TypeError('fetch failed'))).toBe(true)
    expect(isTransientNetError(Object.assign(new Error('x'), { name: 'AbortError' }))).toBe(true)
    expect(isTransientNetError(Object.assign(new Error('x'), { code: 'EAI_AGAIN' }))).toBe(true)
    expect(isTransientNetError(Object.assign(new Error('x'), { retryable: true }))).toBe(true)
  })
  it('tidak mengulang galat non-jaringan', () => {
    expect(isTransientNetError(new Error('PostgREST 400: bad'))).toBe(false)
    expect(isTransientNetError(new TypeError('x is not a function'))).toBe(false)
    expect(isTransientNetError(null)).toBe(false)
  })
  it('status yang layak diulang', () => {
    expect([429, 502, 503, 504].every(isRetryableStatus)).toBe(true)
    expect([400, 401, 404, 500].some(isRetryableStatus)).toBe(false)
  })
})

describe('withRetry', () => {
  it('ECONNRESET lalu sukses → mengembalikan hasil, jeda bertahap', async () => {
    let n = 0
    const delays = []
    const r = await withRetry(async () => { if (++n < 3) throw econnreset(); return 'ok' },
      { ...noSleep, baseMs: 100, onRetry: (_e, _a, d) => delays.push(d) })
    expect(r).toBe('ok')
    expect(n).toBe(3)
    expect(delays).toEqual([100, 200])
  })
  it('galat non-jaringan langsung dilempar tanpa ulang', async () => {
    let n = 0
    await expect(withRetry(async () => { n++; throw new Error('PostgREST 400') }, noSleep)).rejects.toThrow('PostgREST 400')
    expect(n).toBe(1)
  })
  it('menyerah setelah `tries` percobaan', async () => {
    let n = 0
    await expect(withRetry(async () => { n++; throw econnreset() }, { ...noSleep, tries: 3 })).rejects.toThrow('fetch failed')
    expect(n).toBe(3)
  })
})
