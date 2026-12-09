-- ════════════════════════════════════════════════════════════════════════════
-- Bukti migrasi 0073 — jenis report store_custom & campaign.
--   1. Editor bisa membuat report store_custom dan campaign.
--   2. Jenis ngawur tetap ditolak (RPC & constraint).
--   3. Hak & cadangan email dari 0072 tetap berlaku (viewer ditolak, email tak tersimpan).
-- ════════════════════════════════════════════════════════════════════════════
\set ON_ERROR_STOP on
\pset pager off
create or replace function pg_temp.expect_error(sql text, want text) returns text
language plpgsql as $$
begin execute sql; return '❌ GAGAL: seharusnya ditolak (' || want || ')';
exception when others then
  if position(want in SQLERRM) > 0 then return '✅ ditolak: ' || want;
  else return '❌ error lain: ' || SQLERRM; end if; end $$;

insert into auth.users (id, email) values
  ('d7300000-0000-0000-0000-000000000001', 'owner73@contoh.com'),
  ('d7300000-0000-0000-0000-000000000003', 'viewer73@contoh.com');
insert into public.profiles (id, email) values
  ('d7300000-0000-0000-0000-000000000001','owner73@contoh.com'),
  ('d7300000-0000-0000-0000-000000000003','viewer73@contoh.com')
on conflict (id) do nothing;

set role authenticated;
set test.uid = 'd7300000-0000-0000-0000-000000000001';
insert into public.workspaces (id, user_id, name)
values ('d7390000-0000-0000-0000-000000000009','d7300000-0000-0000-0000-000000000001','WS-0073');
reset role; set role service_role;
insert into public.workspace_members (workspace_id, user_id, role) values
  ('d7390000-0000-0000-0000-000000000009','d7300000-0000-0000-0000-000000000003','viewer');

reset role; set role authenticated;
set test.uid = 'd7300000-0000-0000-0000-000000000001';
select public.report_create('d7390000-0000-0000-0000-000000000009', 'store_custom', 'Toko · 1–14 Okt',
  '2026-10-01', '2026-10-14', '1–14 Okt 2026', '{"version":1}', '{}', 'owner73@contoh.com') as r1 \gset
select public.report_create('d7390000-0000-0000-0000-000000000009', 'campaign', 'Campaign · Gajian',
  '2026-10-20', '2026-10-24', '20–24 Okt 2026', '{"version":1}') as r2 \gset
select case when (select count(*) from public.reports where report_type in ('store_custom', 'campaign')) = 2
              and (select created_by_name from public.reports where id = :'r1') = ''
            then '✅ 0073-1. store_custom & campaign tersimpan; nama berbentuk email tetap tak disimpan'
            else '❌ 0073-1. jenis baru tidak tersimpan benar' end as "0073-1";
select pg_temp.expect_error(
  $$select public.report_create('d7390000-0000-0000-0000-000000000009', 'ngawur', 'x', '2026-10-01', '2026-10-02', '', '{}')$$,
  'invalid type') as "0073-2a. jenis ngawur lewat RPC";
reset role; set role service_role;
select pg_temp.expect_error(
  $$insert into public.reports (workspace_id, report_type, name, period_start, period_end, snapshot)
    values ('d7390000-0000-0000-0000-000000000009', 'ngawur', 'x', '2026-10-01', '2026-10-02', '{}')$$,
  'reports_report_type_check') as "0073-2b. jenis ngawur lewat tabel";
reset role; set role authenticated;
set test.uid = 'd7300000-0000-0000-0000-000000000003';
select pg_temp.expect_error(
  $$select public.report_create('d7390000-0000-0000-0000-000000000009', 'campaign', 'x', '2026-10-01', '2026-10-02', '', '{}')$$,
  'not authorized') as "0073-3. viewer membuat report campaign";
select '✅ 0073-9. selesai' as "0073-9";
reset role;
