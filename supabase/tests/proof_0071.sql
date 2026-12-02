-- ════════════════════════════════════════════════════════════════════════════
-- Bukti migrasi 0071 — todo_daily, cek 7 hari (todo_check_save).
--   1. Daftar hari ini tersimpan sekali; simpan kedua mengembalikan yang lama.
--   2. Hasil cek tersimpan sekali per log Selesai; log tunda tak bisa dicek.
--   3. "belum" membuka lagi to-do yang masih selesai + catatannya; Selesai lagi
--      membuang catatan itu.
--   4. Viewer & orang luar ditolak; orang luar melihat 0 baris; tulis langsung ditolak.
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
  ('d7100000-0000-0000-0000-000000000001', 'owner71@contoh.com'),
  ('d7100000-0000-0000-0000-000000000003', 'viewer71@contoh.com'),
  ('d7100000-0000-0000-0000-000000000004', 'luar71@contoh.com');
insert into public.profiles (id, email) values
  ('d7100000-0000-0000-0000-000000000001','owner71@contoh.com'),
  ('d7100000-0000-0000-0000-000000000003','viewer71@contoh.com'),
  ('d7100000-0000-0000-0000-000000000004','luar71@contoh.com')
on conflict (id) do nothing;

set role authenticated;
set test.uid = 'd7100000-0000-0000-0000-000000000001';
insert into public.workspaces (id, user_id, name)
values ('d7190000-0000-0000-0000-000000000009','d7100000-0000-0000-0000-000000000001','WS-0071');
reset role; set role service_role;
insert into public.workspace_members (workspace_id, user_id, role) values
  ('d7190000-0000-0000-0000-000000000009','d7100000-0000-0000-0000-000000000003','viewer');

reset role; set role authenticated;
set test.uid = 'd7100000-0000-0000-0000-000000000001';

-- ── 1. Daftar hari ini ──────────────────────────────────────────────────────
select public.todo_daily_save('d7190000-0000-0000-0000-000000000009', current_date, '[{"key":"a","tab":"iklan"}]') is not null as _1 \gset
select public.todo_daily_save('d7190000-0000-0000-0000-000000000009', current_date, '[{"key":"b","tab":"iklan"}]') ->> 0 as d2 \gset
select case when :'d2' like '%"a"%' and (select count(*) = 1 from public.todo_daily)
            then '✅ 0071-1. daftar hari ini tersimpan sekali; simpan kedua mengembalikan yang lama'
            else '❌ 0071-1. daftar hari ini salah' end as "0071-1";
select pg_temp.expect_error(
  $$select public.todo_daily_save('d7190000-0000-0000-0000-000000000009', current_date - 10, '[]')$$,
  'invalid day') as "0071-1b. hari lampau";

-- ── 2 & 3. Cek 7 hari ───────────────────────────────────────────────────────
select public.todo_act('d7190000-0000-0000-0000-000000000009','iklan:boros:v1:besar:<1','resolve','dikerjakan') is not null as _2 \gset
select public.todo_act('d7190000-0000-0000-0000-000000000009','iklan:boost:v2:>=8:kecil','snooze','belum_sempat') is not null as _3 \gset
select id as selesai_id from public.todo_log where todo_key = 'iklan:boros:v1:besar:<1' \gset
select id as tunda_id from public.todo_log where todo_key = 'iklan:boost:v2:>=8:kecil' \gset
select public.todo_check_save('d7190000-0000-0000-0000-000000000009', :selesai_id, 'belum', null, null, 'Cek 7 hari: video masih boros') as c1 \gset
select public.todo_check_save('d7190000-0000-0000-0000-000000000009', :selesai_id, 'membaik') as c2 \gset
select public.todo_check_save('d7190000-0000-0000-0000-000000000009', :tunda_id, 'membaik') as c3 \gset
select case when :'c1' = 't' and :'c2' = 'f' and :'c3' = 'f'
              and (select check_result = 'belum' and checked_at is not null from public.todo_log where id = :selesai_id)
            then '✅ 0071-2. hasil cek tersimpan sekali per Selesai; log tunda tak bisa dicek'
            else '❌ 0071-2. cek salah' end as "0071-2";
select case when (select status = 'active' and recheck_note = 'Cek 7 hari: video masih boros'
                    from public.todo_states where todo_key = 'iklan:boros:v1:besar:<1')
            then '✅ 0071-3a. "belum" membuka lagi to-do dengan catatannya'
            else '❌ 0071-3a. to-do tidak dibuka lagi' end as "0071-3a";
select public.todo_act('d7190000-0000-0000-0000-000000000009','iklan:boros:v1:besar:<1','resolve','dikerjakan') is not null as _4 \gset
select case when (select status = 'resolved' and recheck_note = '' from public.todo_states where todo_key = 'iklan:boros:v1:besar:<1')
            then '✅ 0071-3b. Selesai lagi membuang catatan cek lama'
            else '❌ 0071-3b. catatan cek menetap' end as "0071-3b";

-- ── 4. Hak ──────────────────────────────────────────────────────────────────
set test.uid = 'd7100000-0000-0000-0000-000000000003';
select pg_temp.expect_error(
  $$select public.todo_daily_save('d7190000-0000-0000-0000-000000000009', current_date, '[]')$$,
  'not authorized') as "0071-4a. viewer menyimpan daftar";
select pg_temp.expect_error(
  format('select public.todo_check_save(%L, %s, %L)', 'd7190000-0000-0000-0000-000000000009', :selesai_id, 'membaik'),
  'not authorized') as "0071-4b. viewer menyimpan cek";
select case when (select count(*) from public.todo_daily) = 1
            then '✅ 0071-4c. viewer membaca daftar harian (untuk Rekap Owner nanti)'
            else '❌ 0071-4c. viewer tak bisa membaca' end as "0071-4c";
set test.uid = 'd7100000-0000-0000-0000-000000000004';
select case when (select count(*) from public.todo_daily) = 0
            then '✅ 0071-4d. orang luar melihat 0 baris'
            else '❌ 0071-4d. BOCOR ke orang luar' end as "0071-4d";
set test.uid = 'd7100000-0000-0000-0000-000000000001';
select pg_temp.expect_error(
  $$insert into public.todo_daily (workspace_id, user_id, day) values ('d7190000-0000-0000-0000-000000000009','d7100000-0000-0000-0000-000000000001', current_date + 1)$$,
  'permission denied') as "0071-4e. tulis langsung";
reset role;
