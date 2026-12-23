// Modul ini memegang service_role — kunci yang menembus SEMUA RLS. Satu-satunya
// yang memisahkan tenant di jalur ini adalah pemeriksaan kepemilikan workspace
// yang dilakukan LEBIH DULU dengan JWT pemanggil. Test ini menjaga urutan itu:
// service_role tak boleh tersentuh sebelum kepemilikan terbukti.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { resolveConnection, connectOfficialServerSide, disconnectServerSide, isTokenError } from './tiktokToken.js'

const JWT = 'jwt-pemanggil'
const MINE = '11111111-1111-1111-1111-111111111111'
const NOT_MINE = '22222222-2222-2222-2222-222222222222'
const SECRET = 'sb_secret_palsu'

const hour = (h) => new Date(Date.now() + h * 3600_000).toISOString()

// Mencatat setiap permintaan supaya bisa dibuktikan siapa memakai kunci apa.
let calls
function stub({ conn, refresh, official, exchange, hasHistory, role = 'owner' } = {}) {
  calls = []
  vi.stubGlobal('fetch', vi.fn(async (url, init = {}) => {
    const u = String(url)
    const key = init.headers?.apikey || ''
    calls.push({ url: u, key, method: init.method || 'GET' })

    if (u.includes('/rest/v1/workspaces')) {
      // Meniru RLS: hanya workspace milik pemanggil yang terlihat.
      const mine = u.includes(MINE)
      return { ok: true, status: 200, text: async () => JSON.stringify(mine ? [{ id: MINE }] : []) }
    }
    if (u.includes('/rpc/is_ws_owner')) return { ok: true, status: 200, json: async () => role === 'owner', text: async () => String(role === 'owner') }
    if (u.includes('/rest/v1/') && init.method === 'DELETE') {
      return hasHistory ? { ok: false, status: 409, text: async () => '{"code":"23503"}' } : { ok: true, status: 204, text: async () => '' }
    }
    if (u.includes('/rest/v1/tiktok_api_connections')) {
      if (init.method === 'POST') { calls.at(-1).body = JSON.parse(init.body); return { ok: true, status: 201, text: async () => '' } }
      return official === 'no-table'
        ? { ok: false, status: 404, text: async () => '{"code":"PGRST205"}' }
        : { ok: true, status: 200, text: async () => JSON.stringify(official ? [official] : []) }
    }
    if (u.includes('oauth2/access_token')) return { ok: true, status: 200, text: async () => JSON.stringify(exchange) }
    if (u.includes('/rest/v1/tiktok_connections')) {
      // PostgREST: return=minimal → badan KOSONG (204 utk PATCH, 201 utk POST).
      if ((init.method || 'GET') === 'PATCH') return { ok: true, status: 204, text: async () => '' }
      if ((init.method || 'GET') === 'POST') return { ok: true, status: 201, text: async () => '' }
      return { ok: true, status: 200, text: async () => JSON.stringify(conn ? [conn] : []) }
    }
    if (u.includes('oauth/token')) {
      return refresh
        ? { ok: true, status: 200, text: async () => JSON.stringify(refresh) }
        : { ok: false, status: 400, text: async () => JSON.stringify({ error: 'invalid_grant' }) }
    }
    throw new Error(`URL tak terduga: ${u}`)
  }))
}

const baseConn = {
  workspace_id: MINE, client_id: 'cid', access_token: 'token-lama',
  refresh_token: 'r1', expires_at: hour(5), advertiser_id: 'adv-1', advertiser_name: 'Toko A',
}

describe('resolveConnection', () => {
  beforeEach(() => {
    process.env.SUPABASE_URL = 'https://x.supabase.co'
    process.env.SUPABASE_ANON_KEY = 'anon'
    process.env.SUPABASE_SECRET_KEY = SECRET
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('menolak workspace milik akun lain SEBELUM service_role dipakai', async () => {
    stub({ conn: baseConn })
    await expect(resolveConnection(JWT, NOT_MINE)).rejects.toSatisfy(
      (e) => isTokenError(e) && e.http === 403 && e.error === 'forbidden_workspace')
    // Inti test: kunci rahasia tidak pernah menyentuh jaringan.
    expect(calls.every(c => c.key !== SECRET)).toBe(true)
    expect(calls.some(c => c.url.includes('tiktok_connections'))).toBe(false)
  })

  it('menolak workspace_id yang bukan UUID tanpa permintaan apa pun', async () => {
    stub({ conn: baseConn })
    await expect(resolveConnection(JWT, 'ngasal')).rejects.toSatisfy(
      (e) => isTokenError(e) && e.http === 400)
    expect(calls).toHaveLength(0)
  })

  it('mengembalikan token tanpa refresh bila masih lama kedaluwarsanya', async () => {
    stub({ conn: baseConn })
    const out = await resolveConnection(JWT, MINE)
    expect(out.access_token).toBe('token-lama')
    expect(out.refreshed).toBe(false)
    expect(calls.some(c => c.url.includes('oauth/token'))).toBe(false)
  })

  it('menyegarkan token yang hampir kedaluwarsa lalu menyimpannya', async () => {
    stub({
      conn: { ...baseConn, expires_at: hour(0.01) },
      refresh: { access_token: 'token-baru', refresh_token: 'r2', expires_in: 7200 },
    })
    const out = await resolveConnection(JWT, MINE)
    expect(out.access_token).toBe('token-baru')
    expect(out.refreshed).toBe(true)
    // Hasil segar wajib dipersist, kalau tidak setiap permintaan menyegarkan lagi.
    expect(calls.some(c => c.method === 'PATCH' && c.url.includes('tiktok_connections'))).toBe(true)
  })

  it('mempertahankan refresh_token lama bila TikTok tak mengirim yang baru', async () => {
    stub({ conn: { ...baseConn, expires_at: hour(-1) }, refresh: { access_token: 'token-baru', expires_in: 7200 } })
    const out = await resolveConnection(JWT, MINE)
    expect(out.refresh_token).toBe('r1')
  })

  it('menyuruh sambungkan ulang bila refresh ditolak TikTok', async () => {
    stub({ conn: { ...baseConn, expires_at: hour(-1) } }) // refresh gagal
    await expect(resolveConnection(JWT, MINE)).rejects.toSatisfy(
      (e) => isTokenError(e) && e.http === 401 && e.error === 'reconnect_required')
  })

  it('memberi tahu bila workspace belum tersambung', async () => {
    stub({ conn: null })
    await expect(resolveConnection(JWT, MINE)).rejects.toSatisfy(
      (e) => isTokenError(e) && e.http === 404 && e.error === 'not_connected')
  })

  it('GAGAL TERTUTUP bila SUPABASE_SECRET_KEY belum diset', async () => {
    delete process.env.SUPABASE_SECRET_KEY
    stub({ conn: baseConn })
    await expect(resolveConnection(JWT, MINE)).rejects.toSatisfy(
      (e) => isTokenError(e) && e.http === 503 && e.error === 'server_unconfigured')
  })
})

describe('pesan saat kunci server tak terbaca', () => {
  beforeEach(() => {
    process.env.SUPABASE_URL = 'https://x.supabase.co'
    process.env.SUPABASE_ANON_KEY = 'anon'
    stub({ conn: baseConn })
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('menyebut apa yang harus dicek saat kunci tak ada sama sekali', async () => {
    delete process.env.SUPABASE_SECRET_KEY
    await expect(resolveConnection(JWT, MINE)).rejects.toSatisfy(
      (e) => e.http === 503 && /Production/.test(e.description) && /Redeploy/.test(e.description))
  })

  it('meneriakkan bahaya bila kunci diberi awalan VITE_', async () => {
    delete process.env.SUPABASE_SECRET_KEY
    process.env.VITE_SUPABASE_SECRET_KEY = 'salah-taruh'
    await expect(resolveConnection(JWT, MINE)).rejects.toSatisfy(
      (e) => e.http === 503 && /BAHAYA/.test(e.description) && /browser/.test(e.description))
    delete process.env.VITE_SUPABASE_SECRET_KEY
  })

  it('membedakan "ada tapi kosong"', async () => {
    process.env.SUPABASE_SECRET_KEY = '   '
    await expect(resolveConnection(JWT, MINE)).rejects.toSatisfy(
      (e) => e.http === 503 && /kosong/.test(e.description))
  })

  it('menerima nama alternatif SUPABASE_SERVICE_ROLE_KEY', async () => {
    delete process.env.SUPABASE_SECRET_KEY
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_alt'
    const out = await resolveConnection(JWT, MINE)
    expect(out.access_token).toBe('token-lama')
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
  })
})

describe('Marketing API resmi', () => {
  beforeEach(() => {
    process.env.SUPABASE_URL = 'https://x.supabase.co'
    process.env.SUPABASE_ANON_KEY = 'anon'
    process.env.SUPABASE_SECRET_KEY = SECRET
    process.env.TIKTOK_APP_SECRET = 'app-secret'
  })
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.TIKTOK_APP_SECRET })
  const granted = (ids) => ({ code: 0, data: { access_token: 'token-resmi', advertiser_ids: ids, scope: [2, 4] } })

  it('yang aktif dipakai tanpa refresh walau token MCP sudah mati', async () => {
    stub({ conn: { ...baseConn, expires_at: hour(-5) }, official: { access_token: 'token-resmi', advertiser_ids: ['adv-1'] } })
    const c = await resolveConnection(JWT, MINE)
    expect(c.access_token).toEqual({ token: 'token-resmi', advertiserIds: ['adv-1'] })
    expect(calls.some(x => x.url.includes('oauth/token'))).toBe(false)
  })
  it('mcpOnly mengembalikan token MCP walau API resmi aktif', async () => {
    stub({ conn: baseConn, official: { access_token: 'token-resmi', advertiser_ids: [] } })
    expect((await resolveConnection(JWT, MINE, { mcpOnly: true })).access_token).toBe('token-lama')
  })
  it('tetap MCP bila migrasi 0076 belum dijalankan', async () => {
    stub({ conn: baseConn, official: 'no-table' })
    expect((await resolveConnection(JWT, MINE)).access_token).toBe('token-lama')
  })
  it('toko baru: baris pilihan dibuat dulu, token langsung aktif dan tak dikembalikan', async () => {
    stub({ conn: null, exchange: granted(['adv-9']) })
    const r = await connectOfficialServerSide(JWT, MINE, 'kode')
    const posts = calls.filter(x => x.method === 'POST' && x.url.includes('/rest/v1/'))
    expect(posts.map(x => x.url.match(/v1\/(\w+)/)[1])).toEqual(['tiktok_connections', 'tiktok_api_connections'])
    expect(posts[1].body).toMatchObject({ access_token: 'token-resmi', is_active: true })
    expect(JSON.stringify(r)).not.toContain('token-resmi')
  })
  it('daftar produk tanpa token MCP: jelaskan izinnya, jangan suruh sambung ulang', async () => {
    stub({ conn: { ...baseConn, access_token: null, refresh_token: null, expires_at: null }, official: { access_token: 'x', advertiser_ids: [] } })
    await expect(resolveConnection(JWT, MINE, { mcpOnly: true })).rejects.toSatisfy(e => e.error === 'product_permission_pending')
  })
  it('anggota yang bukan pemilik tak bisa menyambung atau memutus', async () => {
    stub({ conn: baseConn, role: 'viewer', exchange: granted(['adv-1']) })
    for (const f of [() => connectOfficialServerSide(JWT, MINE, 'kode'), () => disconnectServerSide(JWT, MINE)]) {
      await expect(f()).rejects.toSatisfy(e => e.http === 403 && e.error === 'owner_only')
    }
    expect(calls.every(x => x.key !== SECRET && !x.url.includes('tiktok.com'))).toBe(true)
  })
  it('putuskan: hanya milik sendiri, dan token tetap ada bila barisnya ditolak dihapus', async () => {
    stub()
    await expect(disconnectServerSide(JWT, NOT_MINE)).rejects.toSatisfy(e => e.http === 403)
    expect(calls.some(x => x.method === 'DELETE')).toBe(false)
    await disconnectServerSide(JWT, MINE)
    expect(calls.filter(x => x.method === 'DELETE')).toHaveLength(2)
    stub({ hasHistory: true })
    await expect(disconnectServerSide(JWT, MINE)).rejects.toSatisfy(e => e.error === 'has_history')
    expect(calls.some(x => x.method === 'DELETE' && x.url.includes('tiktok_api_connections'))).toBe(false)
  })
  it('menolak workspace orang lain dan login yang tak mengizinkan akun iklannya', async () => {
    stub({ conn: baseConn, exchange: granted(['lain']) })
    await expect(connectOfficialServerSide(JWT, NOT_MINE, 'kode')).rejects.toSatisfy(e => e.http === 403)
    expect(calls.some(x => x.url.includes('tiktok.com'))).toBe(false)
    await expect(connectOfficialServerSide(JWT, MINE, 'kode')).rejects.toSatisfy(e => e.error === 'advertiser_not_granted')
    expect(calls.some(x => x.method === 'POST' && x.url.includes('tiktok_api_connections'))).toBe(false)
  })
})
