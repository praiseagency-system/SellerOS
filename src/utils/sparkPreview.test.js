import { describe, it, expect } from 'vitest'
import { judgePreview, kodeKedaluwarsa, terikatSekarang, perluJadiTerikat } from './sparkPreview'

const row = { video_id: '7550000000000000001', spark_code: '#kode' }
const NOW = Date.parse('2026-12-18T00:00:00Z')

describe('judgePreview — kode yang sudah kedaluwarsa saat diperiksa', () => {
  it('ditolak TikTok dengan pesan expired → INVALID bertanda expired', () => {
    const v = judgePreview(row, null, 'The authorization code has expired', new Set(), NOW)
    expect(v).toEqual({ status: 'INVALID', preview: { error: 'The authorization code has expired', expired: true } })
    expect(kodeKedaluwarsa(v)).toBe(true)
  })
  it('kode salah biasa tetap INVALID tanpa tanda expired', () => {
    const v = judgePreview(row, null, 'Post code is incorrect', new Set(), NOW)
    expect(v.preview.expired).toBeUndefined()
    expect(kodeKedaluwarsa(v)).toBe(false)
  })
  it('info cocok tapi auth_info sudah EXPIRED / lewat tanggal → tak siap diikat', () => {
    const lewat = judgePreview(row, { item_info: { item_id: row.video_id }, auth_info: { ad_auth_status: 'AUTHORIZED', auth_end_time: '2026-12-01 10:00:00' } }, null, new Set(), NOW)
    expect(lewat.status).toBe('INVALID')
    expect(lewat.preview).toMatchObject({ expired: true, auth_end_time: '2026-12-01 10:00:00' })
    const status = judgePreview(row, { item_info: { item_id: row.video_id }, auth_info: { ad_auth_status: 'EXPIRED' } }, null, new Set(), NOW)
    expect(kodeKedaluwarsa(status)).toBe(true)
  })
  it('izin masih berlaku → READY seperti biasa', () => {
    const v = judgePreview(row, { item_info: { item_id: row.video_id }, auth_info: { ad_auth_status: 'AUTHORIZED', auth_end_time: '2027-01-30 10:00:00' } }, null, new Set(), NOW)
    expect(v.status).toBe('READY')
  })
  it('gagal diikat di lonceng karena kedaluwarsa → ikut dikenali', () => {
    expect(kodeKedaluwarsa({ status: 'FAILED', preview: { error: 'auth code expired' } })).toBe(true)
    expect(kodeKedaluwarsa({ status: 'READY', preview: { expired: true } })).toBe(false)
  })
})

describe('video yang terikat setelah kodenya diperiksa', () => {
  const A = '7550000000000000001', B = '7550000000000000002', C = '7550000000000000003'
  it('potret + ikat/lepas sesudahnya; izin kedaluwarsa/dibatalkan bukan terikat', () => {
    const potret = [{ item_id: A, ad_auth_status: 'AUTHORIZED' }, { item_id: B, ad_auth_status: 'AUTHORIZED' }, { item_id: C, ad_auth_status: 'EXPIRED' }, { item_id: '7550000000000000004', ad_auth_status: 'CANCEL' }]
    expect([...terikatSekarang(potret, null)]).toEqual([A, B])
    expect([...terikatSekarang(potret, new Map([[B, 'UNBIND'], [C, 'BIND']]))]).toEqual([A, C])
  })
  it('siap/gagal/salah yang terikat dipindah; antrean 🔔, NEW, diabaikan, dan yang belum terikat tidak', () => {
    const r = (id, status, video_id = A, approval_id = null) => ({ id, status, video_id, approval_id })
    const rows = [r(1, 'READY'), r(2, 'READY', A, 'ap'), r(3, 'FAILED', A, 'ap'), r(4, 'INVALID'), r(5, 'NEW'), r(6, 'DISMISSED'), r(7, 'BOUND'), r(8, 'READY', B)]
    expect(perluJadiTerikat(rows, new Set([A])).map(x => x.id)).toEqual([1, 3, 4])
    expect(perluJadiTerikat(rows, new Set())).toEqual([])
  })
})
