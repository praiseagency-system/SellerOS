-- ════════════════════════════════════════════════════════════════════════════
-- Bukti migrasi 0072 — reports (snapshot beku, teks tim, link baca-saja).
--   1. Editor membuat report draft; anggota (viewer) membacanya; orang luar 0 baris.
--   2. Snapshot beku: tak bisa diubah, bahkan oleh service_role; periode juga.
--   3. Teks hanya bisa diubah selagi draft; report final terkunci.
--   4. Link: hanya untuk report final; anon membuka lewat report_public, tanpa
--      id workspace; draft/dicabut/token ngawur ditolak; anon tak bisa baca tabel.
--   4i. Email akun tim tak pernah tersimpan/keluar sebagai nama penyusun.
--   5. Viewer & orang luar ditolak menulis; tulis langsung ditolak.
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
  ('d7200000-0000-0000-0000-000000000001', 'owner72@contoh.com'),
  ('d7200000-0000-0000-0000-000000000002', 'editor72@contoh.com'),
  ('d7200000-0000-0000-0000-000000000003', 'viewer72@contoh.com'),
  ('d7200000-0000-0000-0000-000000000004', 'luar72@contoh.com');
insert into public.profiles (id, email) values
  ('d7200000-0000-0000-0000-000000000001','owner72@contoh.com'),
  ('d7200000-0000-0000-0000-000000000002','editor72@contoh.com'),
  ('d7200000-0000-0000-0000-000000000003','viewer72@contoh.com'),
  ('d7200000-0000-0000-0000-000000000004','luar72@contoh.com')
on conflict (id) do nothing;

set role authenticated;
set test.uid = 'd7200000-0000-0000-0000-000000000001';
insert into public.workspaces (id, user_id, name)
values ('d7290000-0000-0000-0000-000000000009','d7200000-0000-0000-0000-000000000001','WS-0072');
set test.uid = 'd7200000-0000-0000-0000-000000000004';
insert into public.workspaces (id, user_id, name)
values ('d7290000-0000-0000-0000-000000000008','d7200000-0000-0000-0000-000000000004','WS-0072-luar');
reset role; set role service_role;
insert into public.workspace_members (workspace_id, user_id, role) values
  ('d7290000-0000-0000-0000-000000000009','d7200000-0000-0000-0000-000000000002','editor'),
  ('d7290000-0000-0000-0000-000000000009','d7200000-0000-0000-0000-000000000003','viewer');

-- ── 1. Buat & baca ──────────────────────────────────────────────────────────
reset role; set role authenticated;
set test.uid = 'd7200000-0000-0000-0000-000000000002';
select public.report_create('d7290000-0000-0000-0000-000000000009', 'store_monthly', 'Bulanan Toko · Contoh',
  '2026-10-01', '2026-10-31', 'Oktober 2026',
  '{"version":1,"kpis":[{"key":"gmv","cur":1000,"prev":null}]}', '{"lampiran":false}', 'Editor Contoh') as rid \gset
select case when (select status = 'draft' and created_by_name = 'Editor Contoh' and share_token is null
                    from public.reports where id = :'rid')
            then '✅ 0072-1a. editor membuat report draft'
            else '❌ 0072-1a. report tidak tersimpan benar' end as "0072-1a";
set test.uid = 'd7200000-0000-0000-0000-000000000003';
select case when (select count(*) from public.reports) = 1
            then '✅ 0072-1b. viewer membaca report workspace-nya'
            else '❌ 0072-1b. viewer tak bisa membaca' end as "0072-1b";
set test.uid = 'd7200000-0000-0000-0000-000000000004';
select case when (select count(*) from public.reports) = 0
            then '✅ 0072-1c. orang luar melihat 0 baris'
            else '❌ 0072-1c. BOCOR ke orang luar' end as "0072-1c";
select pg_temp.expect_error(
  $$select public.report_create('d7290000-0000-0000-0000-000000000009', 'store_monthly', 'x', '2026-10-01', '2026-10-31', '', '{}')$$,
  'not authorized') as "0072-1d. orang luar membuat report di workspace lain";

-- ── 2. Snapshot beku ────────────────────────────────────────────────────────
reset role; set role service_role;
select pg_temp.expect_error(
  format($$update public.reports set snapshot = '{"version":1,"kpis":[]}' where id = %L$$, :'rid'),
  'snapshot is frozen') as "0072-2a. service_role mengubah snapshot";
select pg_temp.expect_error(
  format($$update public.reports set period_end = '2026-11-30' where id = %L$$, :'rid'),
  'report period is frozen') as "0072-2b. service_role menggeser periode";

-- ── 3. Teks hanya selagi draft ──────────────────────────────────────────────
reset role; set role authenticated;
set test.uid = 'd7200000-0000-0000-0000-000000000002';
select public.report_update(:'rid', null, '{"summary":"Ringkasan tim"}', '{"lampiran":true}') as u1 \gset
select case when (select texts ->> 'summary' = 'Ringkasan tim' and show ->> 'lampiran' = 'true'
                    and snapshot -> 'kpis' -> 0 ->> 'cur' = '1000' from public.reports where id = :'rid')
            then '✅ 0072-3a. teks & halaman tersimpan, snapshot tetap'
            else '❌ 0072-3a. teks tak tersimpan / snapshot berubah' end as "0072-3a";
select pg_temp.expect_error(format('select public.report_share(%L)', :'rid'), 'report must be final')
  as "0072-3b. link untuk draft";
select public.report_set_status(:'rid', 'final') as s1 \gset
select pg_temp.expect_error(format($$select public.report_update(%L, null, '{"summary":"ubah"}')$$, :'rid'), 'report is final')
  as "0072-3c. ubah teks report final";

-- ── 4. Link baca-saja ───────────────────────────────────────────────────────
select public.report_share(:'rid') as tok \gset
select public.report_share(:'rid') as tok2 \gset
select case when :'tok' ~ '^[0-9a-f]{32}$' and :'tok' = :'tok2'
            then '✅ 0072-4a. token 32 hex; minta lagi = token yang sama'
            else '❌ 0072-4a. token salah' end as "0072-4a";
reset role; set role anon;
select public.report_public(:'tok') as pub \gset
select case when (:'pub')::jsonb ->> 'name' = 'Bulanan Toko · Contoh'
              and (:'pub')::jsonb -> 'texts' ->> 'summary' = 'Ringkasan tim'
              and (:'pub')::jsonb -> 'snapshot' ->> 'version' = '1'
              and not ((:'pub')::jsonb ? 'workspace_id') and not ((:'pub')::jsonb ? 'id')
              and not ((:'pub')::jsonb ? 'share_token')
            then '✅ 0072-4b. anon membuka report final lewat token (tanpa id workspace/report)'
            else '❌ 0072-4b. isi publik salah' end as "0072-4b";
select pg_temp.expect_error($$select public.report_public('0123456789abcdef0123456789abcdef')$$, 'invalid token')
  as "0072-4c. token tak dikenal";
select pg_temp.expect_error($$select public.report_public('bukan-token')$$, 'invalid token')
  as "0072-4d. token ngawur";
select pg_temp.expect_error($$select count(*) from public.reports$$, 'permission denied')
  as "0072-4e. anon membaca tabel langsung";
select pg_temp.expect_error(
  format('select public.report_create(%L, %L, %L, %L, %L, %L, %L)', 'd7290000-0000-0000-0000-000000000009', 'store_monthly', 'x', '2026-10-01', '2026-10-31', '', '{}'),
  'permission denied') as "0072-4f. anon membuat report";
-- Buka kunci → link mati; kunci lagi → hidup lagi.
reset role; set role authenticated;
set test.uid = 'd7200000-0000-0000-0000-000000000001';
select public.report_set_status(:'rid', 'draft') as s2 \gset
reset role; set role anon;
select pg_temp.expect_error(format('select public.report_public(%L)', :'tok'), 'invalid token')
  as "0072-4g. link report yang dibuka kuncinya";
reset role; set role authenticated;
set test.uid = 'd7200000-0000-0000-0000-000000000001';
select public.report_set_status(:'rid', 'final') as s3 \gset
select public.report_unshare(:'rid') as un \gset
reset role; set role anon;
select pg_temp.expect_error(format('select public.report_public(%L)', :'tok'), 'invalid token')
  as "0072-4h. link yang dicabut";

-- ── 4i. Email tak pernah keluar ke publik ───────────────────────────────────
reset role; set role authenticated;
set test.uid = 'd7200000-0000-0000-0000-000000000002';
select public.report_create('d7290000-0000-0000-0000-000000000009', 'ads_gmvmax', 'Iklan · tanpa nama',
  '2026-10-01', '2026-10-07', '1–7 Okt 2026', '{"version":1}') as rid2 \gset
select public.report_create('d7290000-0000-0000-0000-000000000009', 'ads_gmvmax', 'Iklan · nama email',
  '2026-10-01', '2026-10-07', '1–7 Okt 2026', '{"version":1}', '{}', 'editor72@contoh.com') as rid3 \gset
select public.report_set_status(:'rid2', 'final') as s4 \gset
select public.report_share(:'rid2') as tok3 \gset
reset role; set role anon;
select public.report_public(:'tok3')::text as pub3 \gset
reset role; set role service_role;
select case when position('@' in :'pub3') = 0
              and (select count(*) from public.reports where created_by_name like '%@%') = 0
            then '✅ 0072-4i. penyusun tanpa nama → tak ada email di report maupun di link publik'
            else '❌ 0072-4i. EMAIL BOCOR ke report/link publik' end as "0072-4i";
-- Baris lama yang terlanjur berisi email pun disaring report_public.
reset role;
alter table public.reports disable trigger reports_freeze_snapshot;
update public.reports set created_by_name = 'lama@contoh.com' where id = :'rid2';
alter table public.reports enable trigger reports_freeze_snapshot;
reset role; set role anon;
select public.report_public(:'tok3')::text as pub4 \gset
select case when position('@' in :'pub4') = 0
            then '✅ 0072-4j. nama berbentuk email dikosongkan saat dibaca publik'
            else '❌ 0072-4j. EMAIL BOCOR lewat report_public' end as "0072-4j";
reset role; set role service_role;
delete from public.reports where id in (:'rid2', :'rid3');

-- ── 5. Hak tulis ────────────────────────────────────────────────────────────
reset role; set role authenticated;
set test.uid = 'd7200000-0000-0000-0000-000000000003';
select pg_temp.expect_error(format('select public.report_set_status(%L, %L)', :'rid', 'draft'), 'not authorized')
  as "0072-5a. viewer membuka kunci";
select pg_temp.expect_error(format('select public.report_share(%L)', :'rid'), 'not authorized')
  as "0072-5b. viewer membuat link";
select pg_temp.expect_error(format('select public.report_delete(%L)', :'rid'), 'not authorized')
  as "0072-5c. viewer menghapus";
set test.uid = 'd7200000-0000-0000-0000-000000000004';
select pg_temp.expect_error(format('select public.report_delete(%L)', :'rid'), 'not authorized')
  as "0072-5d. orang luar menghapus";
set test.uid = 'd7200000-0000-0000-0000-000000000002';
select pg_temp.expect_error(
  $$insert into public.reports (workspace_id, report_type, name, period_start, period_end, snapshot)
    values ('d7290000-0000-0000-0000-000000000009', 'store_monthly', 'x', '2026-10-01', '2026-10-31', '{}')$$,
  'permission denied') as "0072-5e. tulis langsung";
select pg_temp.expect_error(format($$update public.reports set name = 'x' where id = %L$$, :'rid'), 'permission denied')
  as "0072-5f. ubah langsung";
select public.report_delete(:'rid') as del \gset
select case when (select count(*) from public.reports) = 0
            then '✅ 0072-5g. editor menghapus report; selesai'
            else '❌ 0072-5g. report tak terhapus' end as "0072-5g";
reset role;
