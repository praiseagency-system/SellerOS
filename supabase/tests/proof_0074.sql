-- ════════════════════════════════════════════════════════════════════════════
-- Bukti migrasi 0074 — gmvmax_video_stats hanya ditulis server.
--   1. service_role menulis; anggota (authenticated) membaca.
--   2. authenticated tak bisa insert/update/delete; anon tak bisa membaca.
--   3. video_id harus berbentuk angka.
-- ════════════════════════════════════════════════════════════════════════════
\set ON_ERROR_STOP on
\pset pager off
create or replace function pg_temp.expect_error(sql text, want text) returns text
language plpgsql as $$
begin execute sql; return '❌ GAGAL: seharusnya ditolak (' || want || ')';
exception when others then
  if position(want in SQLERRM) > 0 then return '✅ ditolak: ' || want;
  else return '❌ error lain: ' || SQLERRM; end if; end $$;

set role service_role;
insert into public.gmvmax_video_stats (video_id, views, likes) values ('7740000000000000001', 1100000, 2971);
select pg_temp.expect_error($$insert into public.gmvmax_video_stats (video_id) values ('bukan-angka')$$, 'gmvmax_video_stats_video_id_check') as "0074-3. video_id ngawur";

reset role; set role authenticated;
set test.uid = 'd7400000-0000-0000-0000-000000000001';
select case when (select views from public.gmvmax_video_stats where video_id = '7740000000000000001') = 1100000
            then '✅ 0074-1. service_role menulis, authenticated membaca'
            else '❌ 0074-1. tak terbaca' end as "0074-1";
select pg_temp.expect_error($$insert into public.gmvmax_video_stats (video_id, views) values ('7740000000000000002', 1)$$, 'permission denied') as "0074-2a. insert";
select pg_temp.expect_error($$update public.gmvmax_video_stats set views = 999999999 where video_id = '7740000000000000001'$$, 'permission denied') as "0074-2b. update (mengarang views)";
select pg_temp.expect_error($$delete from public.gmvmax_video_stats$$, 'permission denied') as "0074-2c. delete";
reset role; set role anon;
select pg_temp.expect_error($$select count(*) from public.gmvmax_video_stats$$, 'permission denied') as "0074-2d. anon membaca";
reset role;
select '✅ 0074-9. selesai' as "0074-9";
