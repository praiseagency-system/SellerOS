// Ulang otomatis untuk galat jaringan SESAAT di job harian laptop.
//
// Kenapa: job 07:30 jalan tak lama setelah laptop bangun. Wi-Fi/TLS sering
// belum stabil. 9 Des 2026: video-stats-scrape mati total karena satu
// `fetch failed (ECONNRESET)` ke Supabase sebelum sempat mulai, dan tarikan
// Pikat Asterixsty gagal "waktu habis". Keduanya hilang sendiri beberapa detik
// kemudian. Galat yang BUKAN jaringan (4xx, token ditolak, data salah) tidak
// diulang: mengulangnya hanya membuang waktu dan menutupi masalah sungguhan.

const NET_CODES = new Set([
  'ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EPIPE',
  'ENETUNREACH', 'ENETDOWN', 'EHOSTUNREACH', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT',
])

export function isTransientNetError(e) {
  if (!e) return false
  if (e.retryable === true) return true
  if (e.name === 'AbortError' || e.name === 'TimeoutError') return true
  const code = e.cause?.code || e.code
  if (code && NET_CODES.has(code)) return true
  // undici: `TypeError: fetch failed` dengan sebab di e.cause.
  return e instanceof TypeError && /fetch failed/i.test(e.message || '')
}

// Status HTTP yang layak diulang (server sibuk/gateway), bukan galat klien.
export const isRetryableStatus = (s) => s === 429 || s === 502 || s === 503 || s === 504

// Jalankan fn; bila galat sesaat, ulang dengan jeda bertahap (base, 2×, 4×, …).
// tries = total percobaan. onRetry(e, attempt, delayMs) untuk log.
export async function withRetry(fn, {
  tries = 4, baseMs = 5000, isRetryable = isTransientNetError, onRetry = null,
  sleep = (ms) => new Promise(r => setTimeout(r, ms)),
} = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn(attempt)
    } catch (e) {
      if (attempt >= tries || !isRetryable(e)) throw e
      const delay = baseMs * 2 ** (attempt - 1)
      if (onRetry) onRetry(e, attempt, delay)
      await sleep(delay)
    }
  }
}
