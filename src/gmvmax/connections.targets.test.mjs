import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadDateEffectiveTargets } from './connections.mjs'

// Klien Supabase palsu: tiap tabel → barisnya; filter .not() diterapkan sungguhan.
const fakeSb = (tables) => ({ from: (t) => {
  let rows = tables[t] || []
  const q = { select: () => q, not: (col) => { rows = rows.filter(r => r[col] != null); return q }, then: (ok) => ok({ data: rows, error: null }) }
  return q
} })

test('toko baru ikut ditarik; toko ber-riwayat tetap memakai keanggotaannya; toko tanpa pilihan dilewati', async () => {
  const targets = await loadDateEffectiveTargets(fakeSb({
    gmvmax_tenant_advertisers: [
      { workspace_id: 'lama', store_id: 's1', advertiser_id: 'a-lama', advertiser_role: 'LEGACY', is_active: false, metadata: { effective_to: '2026-12-01' }, priority: 200 },
      { workspace_id: 'lama', store_id: 's1', advertiser_id: 'a-baru', advertiser_role: 'PRIMARY', is_active: true, metadata: {}, priority: 100 },
    ],
    tiktok_connections: [
      { workspace_id: 'lama', advertiser_id: 'a-baru', store_id: 's1' },
      { workspace_id: 'baru', advertiser_id: 'b', store_id: 's2' },
      { workspace_id: 'belum-pilih', advertiser_id: null, store_id: null },
    ],
  }), '2026-12-23')
  assert.deepEqual(targets.map(t => [t.workspaceId, t.advertiserId, t.storeId]), [['lama', 'a-baru', 's1'], ['baru', 'b', 's2']])
})
