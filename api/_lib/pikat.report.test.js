import { describe, it, expect, vi, beforeEach } from 'vitest'

// reportToPikat dengan database tiruan: tiap path PostgREST dijawab dari tabel kecil.
const db = vi.hoisted(() => ({ inbox: [], conn: [], auth: [], approvals: [] }))
// Potret tanggal D diambil worker pagi D+1 (00:30 UTC = 07:30 WIB).
const nextDay = vi.hoisted(() => (d) => new Date(Date.parse(d + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10))
vi.mock('./guard.js', () => ({ selectAsUser: vi.fn() }))
vi.mock('./team.js', () => {
  class TeamError extends Error { constructor(status, error, description) { super(description); this.status = status; this.error = error } }
  const service = vi.fn(async (path) => {
    if (path.startsWith('pikat_links')) return [{ token: 'psl_x' }]
    if (path.startsWith('tiktok_connections')) return db.conn
    if (path.startsWith('pikat_spark_inbox')) {
      const off = Number(/offset=(\d+)/.exec(path)[1]), lim = Number(/limit=(\d+)/.exec(path)[1])
      return db.inbox.slice(off, off + lim)
    }
    if (path.startsWith('gmvmax_spark_auth')) {
      const adv = /advertiser_id=eq\.(\d+)/.exec(path)?.[1]
      const rows = db.auth.filter(a => !adv || a.advertiser_id === adv)
      if (path.includes('select=snapshot_date,created_at&order')) {
        const d = rows.map(a => a.snapshot_date).sort().reverse()[0]
        return d ? [{ snapshot_date: d, created_at: `${d}T00:30:00+00:00`.replace(d, nextDay(d)) }] : []
      }
      const d = /snapshot_date=eq\.([\d-]+)/.exec(path)[1]
      return rows.filter(a => a.snapshot_date === d)
    }
    if (path.startsWith('gmvmax_approvals')) {
      const since = decodeURIComponent(/executed_at=gt\.([^&]+)/.exec(path)[1])
      return db.approvals.filter(a => a.status === 'EXECUTED' && a.executed_at > since)
    }
    throw new Error('path tak dikenal: ' + path)
  })
  return { service, TeamError }
})

const { reportToPikat, activeSparkAuth } = await import('./pikat.js')

const vid = (i) => String(7550000000000000000n + BigInt(i))
const OLD = '7313535999831769090', NEW = '7608973351255834641'

function pikatPalsu({ reportedAt = '2026-12-18T10:00:00.000Z', cleared = 7 } = {}) {
  const calls = []
  const f = vi.fn(async (url, init) => {
    const body = JSON.parse(init.body)
    calls.push({ path: new URL(url).pathname, ...body })
    const res = body.fullSync ? { saved: 0, cleared } : { saved: body.items.length, ...(reportedAt ? { reportedAt } : {}) }
    return { ok: true, status: 200, text: async () => JSON.stringify(res) }
  })
  return { f, calls }
}

beforeEach(() => {
  db.conn = [{ advertiser_id: NEW }]
  db.inbox = []
  db.auth = []
  db.approvals = []
})

describe('activeSparkAuth', () => {
  it('hanya potret akun di Pengaturan → Integrasi, bukan akun lama', async () => {
    db.auth = [
      { advertiser_id: OLD, snapshot_date: '2026-12-04', item_id: vid(1), ad_auth_status: 'AUTHORIZED' },
      { advertiser_id: NEW, snapshot_date: '2026-12-17', item_id: vid(2), ad_auth_status: 'AUTHORIZED' },
    ]
    const r = await activeSparkAuth('ws')
    expect(r.snapshotDate).toBe('2026-12-17')
    expect(r.rows.map(a => a.item_id)).toEqual([vid(2)])
  })
  it('belum pilih advertiser → potret terbaru se-workspace (perilaku lama)', async () => {
    db.conn = []
    db.auth = [{ advertiser_id: OLD, snapshot_date: '2026-12-04', item_id: vid(1), ad_auth_status: 'AUTHORIZED' }]
    expect((await activeSparkAuth('ws')).rows).toHaveLength(1)
  })
})

describe('reportToPikat', () => {
  it('mengirim SEMUA kode per 1000, lalu minta Pikat membersihkan status basi', async () => {
    db.inbox = Array.from({ length: 2871 }, (_, i) => ({ video_id: vid(i), spark_code: '#k' + i, status: 'READY' }))
    const { f, calls } = pikatPalsu()
    const r = await reportToPikat('ws', f)
    expect(calls.map(c => c.items.length)).toEqual([1000, 1000, 871, 0])
    expect(calls[3].fullSync).toEqual({ since: '2026-12-18T10:00:00.000Z' })
    expect(calls.every(c => c.path === '/api/v1/selleros/spark-status')).toBe(true)
    expect(r).toEqual({ reported: 2871, dibersihkan: 7 })
  })

  it('otorisasi akun lama tak lagi terkirim sebagai Terikat', async () => {
    db.inbox = [
      { video_id: vid(1), spark_code: '#a', status: 'READY' },
      { video_id: vid(2), spark_code: '#b', status: 'READY' },
    ]
    db.auth = [
      { advertiser_id: OLD, snapshot_date: '2026-12-04', item_id: vid(1), ad_auth_status: 'AUTHORIZED', auth_end_time: '2027-09-24T13:38:03+00:00' },
      { advertiser_id: NEW, snapshot_date: '2026-12-17', item_id: vid(2), ad_auth_status: 'AUTHORIZED', auth_end_time: '2027-01-30T00:00:00+00:00' },
    ]
    const { f, calls } = pikatPalsu()
    await reportToPikat('ws', f)
    const st = Object.fromEntries(calls[0].items.map(i => [i.videoId, i.status]))
    expect(st).toEqual({ [vid(1)]: 'PENDING', [vid(2)]: 'BOUND' })
  })

  it('panen akun aktif dikirim ulang SEBELUM pembersihan (supaya tak ikut terhapus)', async () => {
    db.inbox = [{ video_id: vid(1), spark_code: '#a', status: 'READY' }]
    db.auth = [
      { advertiser_id: OLD, snapshot_date: '2026-12-04', item_id: vid(7), auth_code: '#lama', ad_auth_status: 'AUTHORIZED' },
      { advertiser_id: NEW, snapshot_date: '2026-12-17', item_id: vid(8), auth_code: '#baru', ad_auth_status: 'AUTHORIZED', auth_end_time: '2027-01-30T00:00:00+00:00' },
    ]
    const { f, calls } = pikatPalsu()
    await reportToPikat('ws', f)
    expect(calls.map(c => c.path.split('/').pop())).toEqual(['spark-status', 'spark-harvest', 'spark-status'])
    expect(calls[1].items).toEqual([{ videoId: vid(8), sparkCode: '#baru', authEndTime: '2027-01-30T00:00:00+00:00', status: 'AUTHORIZED' }])
    expect(calls[2].fullSync).toBeTruthy()
  })

  // 18 Des 2026: 3 video diikat lewat "Tambah kode" jam 16.49 WIB — sesudah potret
  // pagi — dan kodenya ada di kotak Pikat sebagai READY. Harus langsung Terikat.
  it('ikatan manual sesudah potret diambil → langsung BOUND; lepas → PENDING', async () => {
    db.inbox = [
      { video_id: vid(1), spark_code: '#a', status: 'READY' },
      { video_id: vid(2), spark_code: '#b', status: 'BOUND', decided_at: '2026-12-14T06:44:39Z' },
      { video_id: vid(3), spark_code: '#c', status: 'READY' },
    ]
    db.auth = [{ advertiser_id: NEW, snapshot_date: '2026-12-17', item_id: vid(2), ad_auth_status: 'AUTHORIZED', auth_end_time: '2027-12-14T00:00:00+00:00' }]
    db.approvals = [
      { action_type: 'SPARK_BIND', status: 'EXECUTED', executed_at: '2026-12-18T09:50:30Z', target: { video_id: vid(1) } },
      { action_type: 'SPARK_UNBIND', status: 'EXECUTED', executed_at: '2026-12-18T10:00:00Z', target: { video_id: vid(2) } },
      { action_type: 'SPARK_BIND', status: 'EXECUTED', executed_at: '2026-12-17T09:00:00Z', target: { video_id: vid(3) } }, // sebelum potret
    ]
    const { f, calls } = pikatPalsu()
    await reportToPikat('ws', f)
    const st = Object.fromEntries(calls[0].items.map(i => [i.videoId, i.status]))
    expect(st).toEqual({ [vid(1)]: 'BOUND', [vid(2)]: 'PENDING', [vid(3)]: 'PENDING' })
  })

  it('Pikat versi lama (tanpa reportedAt) → tak ada permintaan pembersihan', async () => {
    db.inbox = [{ video_id: vid(1), spark_code: '#a', status: 'READY' }]
    const { f, calls } = pikatPalsu({ reportedAt: null })
    const r = await reportToPikat('ws', f)
    expect(calls).toHaveLength(1)
    expect(r.dibersihkan).toBeNull()
  })
})

describe('statusForPikat — kode kedaluwarsa', () => {
  it('INVALID/FAILED karena kedaluwarsa → EXPIRED (kotak Kedaluwarsa di Pikat)', async () => {
    const { statusForPikat } = await import('./pikat.js')
    const r = statusForPikat({ video_id: vid(1), spark_code: '#a', status: 'INVALID', preview: { error: 'izin spark sudah kedaluwarsa', expired: true, auth_end_time: '2026-12-01 10:00:00' } }, null)
    expect(r).toMatchObject({ status: 'EXPIRED', authEndTime: '2026-12-01 10:00:00' })
    expect(statusForPikat({ video_id: vid(2), spark_code: '#b', status: 'FAILED', preview: { error: 'Authorization has expired' } }, null).status).toBe('EXPIRED')
    expect(statusForPikat({ video_id: vid(3), spark_code: '#c', status: 'INVALID', preview: { error: 'Post code is incorrect' } }, null).status).toBe('INVALID')
    const siap = { video_id: vid(4), spark_code: '#d', status: 'READY', preview: { auth_end_time: '2026-12-01 10:00:00' } }
    expect(statusForPikat(siap, null, Date.parse('2026-12-18T00:00:00Z'))).toMatchObject({ status: 'EXPIRED', authEndTime: '2026-12-01 10:00:00' })
    expect(statusForPikat({ ...siap, preview: { auth_end_time: '2027-01-01 10:00:00' } }, null, Date.parse('2026-12-18T00:00:00Z')).status).toBe('PENDING')
  })
})
