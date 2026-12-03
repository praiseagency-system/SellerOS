-- ============================================================================
-- AsterixSty pindah akun iklan (migrasi akun ads), pola sama dengan Dasfelix
-- 2026-07-19. DATA saja, tidak mengubah skema.
--
--   akun lama 7313535999831769090 → LEGACY, nonaktif, hari aktif terakhir
--                                   2026-12-01 (metadata.effective_to)
--   akun baru 7608973351255834641 → PRIMARY aktif, koneksi token yang sama
--
-- Worker dengan GMVMAX_TENANT_SOURCE=membership menarik advertiser yang aktif
-- pada tanggal snapshot (sourceModel.activeOnDate): s/d 1 Des akun lama ikut,
-- 1 Des keduanya dijumlahkan, mulai 2 Des hanya akun baru. Registry kode
-- (src/gmvmax/advertisers.mjs) ikut diperbarui untuk mode registry/backfill.
--
-- Urutan penting: akun lama diturunkan dulu, karena hanya boleh ada satu
-- PRIMARY aktif per connection_group (index gmvmax_tenant_adv_one_active_primary).
--
-- Aman diulang. Supabase → SQL Editor.
-- ============================================================================
begin;

update public.gmvmax_tenant_advertisers
   set advertiser_role = 'LEGACY',
       is_active       = false,
       priority        = 200,
       metadata        = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
                           'advertiser_name', 'AsterixSty (akun lama)',
                           'reason', 'ACCOUNT_MIGRATION_COMPLETED',
                           'effective_to', '2026-12-01',
                           'transition_completed', true),
       updated_at      = now()
 where workspace_id  = '10280d7b-2994-4a40-b639-2d88e0e2018b'
   and advertiser_id = '7313535999831769090';

insert into public.gmvmax_tenant_advertisers
  (workspace_id, store_id, connection_group_id, source_connection_id,
   advertiser_id, advertiser_role, is_active, priority, metadata)
select l.workspace_id, l.store_id, l.connection_group_id, l.source_connection_id,
       '7608973351255834641', 'PRIMARY', true, 100,
       jsonb_build_object('advertiser_name', 'AsterixSty (akun baru)')
  from public.gmvmax_tenant_advertisers l
 where l.workspace_id  = '10280d7b-2994-4a40-b639-2d88e0e2018b'
   and l.advertiser_id = '7313535999831769090'
on conflict (workspace_id, advertiser_id) do update
   set advertiser_role = 'PRIMARY', is_active = true, priority = 100,
       updated_at = now();

commit;

-- Cek: harus 2 baris (LEGACY nonaktif + PRIMARY aktif).
select advertiser_id, advertiser_role, is_active, metadata->>'effective_to' as effective_to
  from public.gmvmax_tenant_advertisers
 where workspace_id = '10280d7b-2994-4a40-b639-2d88e0e2018b'
 order by priority;
