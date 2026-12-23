// Retry berbatas untuk panggilan BACA ke TikTok. Error auth & permintaan salah
// langsung dilempar; rate limit menunggu hitungan detik; sisanya eksponensial.
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

export async function withTiktokRetry(fn, { maxRetries, baseDelayMs, rateLimitDelayMs, label }) {
  let last
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try { return await fn(attempt) }
    catch (e) {
      if (e.code === 'AUTH_EXPIRED' || e.nonRetryable) throw e
      last = e
      if (attempt < maxRetries) await sleep(e.rateLimited ? rateLimitDelayMs * (attempt + 1) : baseDelayMs * 2 ** attempt)
    }
  }
  const e = new Error(`${label} gagal setelah ${maxRetries + 1} percobaan: ${last?.message}`)
  e.code = last?.code || 'TIKTOK_API_ERROR'
  throw e
}
