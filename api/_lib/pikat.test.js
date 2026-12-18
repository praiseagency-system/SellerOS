import { describe, it, expect, vi } from 'vitest'
import { planInbox, fetchPikatCodes, connectLink } from './pikat.js'

const WS = '22220000-0000-0000-0000-00000000000a'
const item = (o = {}) => ({
  videoId: '7550000000000000001', sparkCode: '#kodeAsli123456789012345', tiktokUsername: 'kreator',
  source: 'sample', label: 'Serum', views: 100, uploadedAt: null, recordedAt: '2026-09-20T00:00:00.000Z', ...o,
})

describe('planInbox', () => {
  it('video baru → baris penuh berstatus NEW', () => {
    const p = planInbox(WS, [item()], [], 'T')
    expect(p.baru).toBe(1)
    expect(p.full[0]).toMatchObject({ workspace_id: WS, video_id: '7550000000000000001', status: 'NEW', spark_code: '#kodeAsli123456789012345' })
    expect(p.meta).toEqual([])
  })

  it('kode sama → hanya metadata; status & keputusan tim Ads tak disentuh', () => {
    const p = planInbox(WS, [item({ views: 999 })], [{ video_id: '7550000000000000001', spark_code: '#kodeAsli123456789012345', status: 'DISMISSED' }], 'T')
    expect(p.full).toEqual([])
    expect(p.meta[0].views).toBe(999)
    expect(p.meta[0]).not.toHaveProperty('status')
    // NOT NULL diperiksa pada baris calon upsert — kode (yang sama) wajib ikut.
    expect(p.meta[0].spark_code).toBe('#kodeAsli123456789012345')
  })

  it('kode berganti → kembali NEW, keputusan lama dihapus', () => {
    const p = planInbox(WS, [item({ sparkCode: '#kodeBaru999999999999999' })], [{ video_id: '7550000000000000001', spark_code: '#kodeAsli123456789012345', status: 'INVALID' }], 'T')
    expect(p.berubah).toBe(1)
    expect(p.full[0]).toMatchObject({ status: 'NEW', preview: null, approval_id: null, decided_by: null })
  })

  it('video ID tak sah / kode kosong dibuang', () => {
    const p = planInbox(WS, [item({ videoId: 'abc' }), item({ sparkCode: '  ' })], [], 'T')
    expect(p.full).toEqual([])
    expect(p.meta).toEqual([])
  })
})

const resp = (status, body) => ({ status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(body) })

describe('fetchPikatCodes', () => {
  it('meneruskan token sebagai Bearer', async () => {
    const f = vi.fn().mockResolvedValue(resp(200, { workspace: { id: 7, name: 'A' }, items: [] }))
    await fetchPikatCodes('psl_x', { days: 1, limit: 1 }, f)
    expect(f.mock.calls[0][0]).toMatch(/\/api\/v1\/selleros\/spark-codes\?days=1&limit=1$/)
    expect(f.mock.calls[0][1].headers.Authorization).toBe('Bearer psl_x')
  })

  it('401 dari Pikat → galat token ditolak (bukan "Pikat mati")', async () => {
    const f = vi.fn().mockResolvedValue(resp(401, { error: 'x' }))
    await expect(fetchPikatCodes('psl_x', {}, f)).rejects.toMatchObject({ error: 'pikat_token_rejected' })
  })

  it('jaringan putus → pikat_unreachable', async () => {
    const f = vi.fn().mockRejectedValue(new Error('ECONNRESET'))
    await expect(fetchPikatCodes('psl_x', {}, f)).rejects.toMatchObject({ error: 'pikat_unreachable' })
  })
})

describe('connectLink', () => {
  it('menolak token yang bukan psl_ tanpa memanggil Pikat', async () => {
    const f = vi.fn()
    await expect(connectLink(WS, 'u', 'pxa_salah', f)).rejects.toMatchObject({ error: 'invalid_token' })
    expect(f).not.toHaveBeenCalled()
  })

  it('token yang ditolak Pikat tak disimpan', async () => {
    const f = vi.fn().mockResolvedValue(resp(401, {}))
    await expect(connectLink(WS, 'u', 'psl_' + 'a'.repeat(43), f)).rejects.toMatchObject({ error: 'pikat_token_rejected' })
  })
})

import { statusForPikat, isMissingColumn, petaIkatan } from './pikat.js'

describe('statusForPikat', () => {
  const row = (status, preview = null) => ({ video_id: '7550000000000000001', spark_code: '#k', status, preview })
  const NOW = Date.parse('2026-09-28T00:00:00Z')
  it('terikat (dari kotak atau potret otorisasi) → BOUND dengan tanggal habis', () => {
    expect(statusForPikat(row('BOUND'), { ad_auth_status: 'AUTHORIZED', auth_end_time: '2026-10-27 00:00:00' }, NOW))
      .toMatchObject({ status: 'BOUND', authEndTime: '2026-10-27 00:00:00' })
    expect(statusForPikat(row('READY'), { ad_auth_status: 'AUTHORIZED', auth_end_time: '2026-10-27 00:00:00' }, NOW).status).toBe('BOUND')
  })
  it('izin lewat / EXPIRED → EXPIRED', () => {
    expect(statusForPikat(row('BOUND'), { ad_auth_status: 'AUTHORIZED', auth_end_time: '2026-09-01 00:00:00' }, NOW).status).toBe('EXPIRED')
    expect(statusForPikat(row('ALREADY'), { ad_auth_status: 'EXPIRED' }, NOW).status).toBe('EXPIRED')
  })
  it('vonis kotak diteruskan; NEW/READY = PENDING', () => {
    expect(statusForPikat(row('INVALID', { error: 'x' }), null, NOW)).toMatchObject({ status: 'INVALID', detail: 'x' })
    expect(statusForPikat(row('MISMATCH', { item_id: '9' }), null, NOW).detail).toBe('kode untuk video 9')
    expect(statusForPikat(row('NEW'), null, NOW).status).toBe('PENDING')
    expect(statusForPikat(row('DISMISSED'), null, NOW).status).toBe('DISMISSED')
  })

  // 18 Des 2026: AsterixSty pindah akun ads. Vonis "terikat" yang lebih tua dari
  // potret akun aktif bisa milik akun lama → potret yang menentukan.
  it('ada potret akun aktif → vonis BOUND/ALREADY lama tak dipercaya', () => {
    const opt = { snapshotDate: '2026-12-17' }
    const lama = { ...row('BOUND'), decided_at: '2026-11-20T03:00:00Z' }
    expect(statusForPikat(lama, null, NOW, opt).status).toBe('PENDING')
    expect(statusForPikat(row('ALREADY'), null, NOW, opt).status).toBe('PENDING')
  })
  it('diikat setelah potret diambil (tanggal WIB) → tetap BOUND', () => {
    const opt = { snapshotDate: '2026-12-17' }
    expect(statusForPikat({ ...row('BOUND'), decided_at: '2026-12-18T09:28:46Z' }, null, NOW, opt).status).toBe('BOUND')
    // 17 Des 20:00 UTC = 18 Des 03:00 WIB
    expect(statusForPikat({ ...row('BOUND'), decided_at: '2026-12-17T20:00:00Z' }, null, NOW, { snapshotDate: '2026-12-18' }).status).toBe('BOUND')
  })
  it('potret akun aktif menyatakan AUTHORIZED → BOUND apa pun vonis kotaknya', () => {
    expect(statusForPikat(row('READY'), { ad_auth_status: 'AUTHORIZED', auth_end_time: '2026-10-27 00:00:00' }, NOW, { snapshotDate: '2026-12-17' }).status).toBe('BOUND')
  })
})

describe('petaIkatan', () => {
  it('ikat/lepas terakhir per video yang menang; id dari target atau read-back', () => {
    const m = petaIkatan([
      { action_type: 'SPARK_UNBIND', executed_at: '2026-12-18T11:00:00Z', target: { video_id: '7550000000000000001' } },
      { action_type: 'SPARK_BIND', executed_at: '2026-12-18T10:00:00Z', target: { video_id: '7550000000000000001' } },
      { action_type: 'SPARK_BIND', executed_at: '2026-12-18T10:00:00Z', target: {}, execution_result: { read_back: { item_id: '7550000000000000002' } } },
      { action_type: 'SPARK_BIND', executed_at: '2026-12-18T10:00:00Z', target: { video_id: null } },
    ])
    expect(Object.fromEntries(m)).toEqual({ '7550000000000000001': 'UNBIND', '7550000000000000002': 'BIND' })
  })
  it('statusForPikat: BIND → BOUND tanpa tanggal lama; UNBIND → PENDING', () => {
    const r = { video_id: '7550000000000000001', spark_code: '#k', status: 'BOUND' }
    expect(statusForPikat(r, { ad_auth_status: 'AUTHORIZED', auth_end_time: '2027-01-01 00:00:00' }, 0, { ikatan: 'UNBIND' }).status).toBe('PENDING')
    expect(statusForPikat({ ...r, status: 'READY' }, null, 0, { ikatan: 'BIND' })).toMatchObject({ status: 'BOUND', authEndTime: null })
  })
  it('vonis BOUND dibanding jam potret diambil bila ada', () => {
    const r = { video_id: '7550000000000000001', spark_code: '#k', status: 'BOUND', decided_at: '2026-12-18T05:00:00Z' }
    const opt = { snapshotDate: '2026-12-17', capturedAt: '2026-12-18T00:32:59Z' }
    expect(statusForPikat(r, null, 0, opt).status).toBe('BOUND')
    expect(statusForPikat({ ...r, decided_at: '2026-12-18T00:10:00Z' }, null, 0, opt).status).toBe('PENDING')
  })
})

describe('planInbox — metrik', () => {
  it('membawa likes/comments/shares/gmv_organic', () => {
    const p = planInbox(WS, [item({ likes: 5, comments: '2', shares: null, gmvOrganik: 125000 })], [], 'T')
    expect(p.full[0]).toMatchObject({ likes: 5, comments: 2, shares: null, gmv_organic: 125000 })
  })
  it('kenali galat kolom belum ada (0065 belum dijalankan)', () => {
    expect(isMissingColumn({ description: "PostgREST 400: {\"code\":\"PGRST204\",\"message\":\"Could not find the 'likes' column\"}" })).toBe(true)
    expect(isMissingColumn({ description: 'PostgREST 500: boom' })).toBe(false)
  })
})

import { planRequests, stableAuthorizedIds } from './pikat.js'

describe('planRequests (F4) — hanya dari "Minta kode"', () => {
  it('pipeline berstatus diminta & belum terotorisasi → permintaan', () => {
    const r = planRequests([
      { video_id: '7550000000000000001', status: 'diminta', roas: 8.7, created_at: '2026-09-29T03:00:00Z' },
      { video_id: '7550000000000000002', status: 'ada_kode', roas: 5, created_at: '2026-09-29T03:00:00Z' },
      { video_id: '7550000000000000003', status: 'diminta', roas: null, created_at: '2026-09-29T03:00:00Z' },
    ], new Set(['7550000000000000003']))
    expect(r).toEqual([{ videoId: '7550000000000000001', detail: 'Diminta tim Ads 29 Sep · ROAS 8,7x saat diminta' }])
  })
  it('tanpa klik Minta kode → tak ada permintaan', () => {
    expect(planRequests([], new Set())).toEqual([])
  })
  it('otorisasi habis ≤7 hari: ditagih sebagai perpanjangan; yang masih lama tidak', () => {
    const now = Date.parse('2026-12-03T00:00:00Z')
    const { stable, expiring } = stableAuthorizedIds([
      { item_id: '7550000000000000001', ad_auth_status: 'AUTHORIZED', auth_end_time: '2026-12-06T00:00:00Z' },
      { item_id: '7550000000000000002', ad_auth_status: 'AUTHORIZED', auth_end_time: '2027-01-20T00:00:00Z' },
      { item_id: '7550000000000000003', ad_auth_status: 'EXPIRED', auth_end_time: '2026-11-20T00:00:00Z' },
    ], now)
    expect([...stable]).toEqual(['7550000000000000002'])
    const r = planRequests([
      { video_id: '7550000000000000001', status: 'diminta', roas: 9, created_at: '2026-12-03T03:00:00Z' },
      { video_id: '7550000000000000002', status: 'diminta', roas: 9, created_at: '2026-12-03T03:00:00Z' },
    ], stable, expiring)
    expect(r).toHaveLength(1)
    expect(r[0].detail).toMatch(/^Perpanjang otorisasi \(habis 6 Des\)/)
  })
})

import { sanitizeAuthCode } from '../gmvmax/tt-video.js'

describe('sanitizeAuthCode', () => {
  it("'+' dikirim apa adanya (bukan %2B) — terbukti ke TikTok 28 Sep", () => {
    expect(sanitizeAuthCode(' #+v08a+b/c= ')).toBe('#+v08a+b/c=')
  })
  it('karakter tak terlihat dibuang', () => {
    expect(sanitizeAuthCode('⁠#abc​')).toBe('#abc')
  })
})
