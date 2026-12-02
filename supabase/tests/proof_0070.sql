-- ════════════════════════════════════════════════════════════════════════════
-- Bukti migrasi 0070 — Next To-do (todo_states, todo_log, RPC todo_act).
--
-- YANG DIBUKTIKAN:
--   1. Selesai tersimpan + tercatat di log; tanpa hasil ditolak.
--   2. Tunda menyembunyikan 7 hari dan menghitung tunda.
--   3. Tunda ke-3 oleh editor = naik ke Owner (tetap tampil, escalated_at terisi).
--   4. Sesudah naik, editor tak boleh menunda lagi; owner boleh.
--   5. Owner tidak pernah "naik" (tunda ke-3 owner = tunda biasa).
--   6. Viewer tak bisa bertindak; orang luar tak bisa bertindak & melihat 0 baris;
--      anon ditolak; tulis langsung ke tabel ditolak.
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
  ('d7000000-0000-0000-0000-000000000001', 'owner70@contoh.com'),
  ('d7000000-0000-0000-0000-000000000002', 'editor70@contoh.com'),
  ('d7000000-0000-0000-0000-000000000003', 'viewer70@contoh.com'),
  ('d7000000-0000-0000-0000-000000000004', 'luar70@contoh.com');
insert into public.profiles (id, email) values
  ('d7000000-0000-0000-0000-000000000001','owner70@contoh.com'),
  ('d7000000-0000-0000-0000-000000000002','editor70@contoh.com'),
  ('d7000000-0000-0000-0000-000000000003','viewer70@contoh.com'),
  ('d7000000-0000-0000-0000-000000000004','luar70@contoh.com')
on conflict (id) do nothing;

set role authenticated;
set test.uid = 'd7000000-0000-0000-0000-000000000001';
insert into public.workspaces (id, user_id, name)
values ('d7090000-0000-0000-0000-000000000009','d7000000-0000-0000-0000-000000000001','WS-0070');

reset role; set role service_role;
insert into public.workspace_members (workspace_id, user_id, role) values
  ('d7090000-0000-0000-0000-000000000009','d7000000-0000-0000-0000-000000000002','editor'),
  ('d7090000-0000-0000-0000-000000000009','d7000000-0000-0000-0000-000000000003','viewer');

-- ── 1. Selesai ──────────────────────────────────────────────────────────────
reset role; set role authenticated;
set test.uid = 'd7000000-0000-0000-0000-000000000002';
select pg_temp.expect_error(
  $$select public.todo_act('d7090000-0000-0000-0000-000000000009','k:selesai','resolve','')$$,
  'detail required') as "0070-1a. selesai tanpa hasil";
-- Panggil dulu, periksa sesudahnya: dalam SATU statement snapshot belum melihat tulisan RPC.
select public.todo_act('d7090000-0000-0000-0000-000000000009','k:selesai','resolve','dikerjakan',
                       'Judul A','iklan','boost','Editor') ->> 'result' as s1 \gset
select case when :'s1' = 'resolved'
              and (select status = 'resolved' and outcome = 'dikerjakan' and resolved_by_name = 'Editor'
                     from public.todo_states where todo_key = 'k:selesai')
              and (select count(*) = 1 from public.todo_log where todo_key = 'k:selesai' and action = 'selesai' and detail = 'dikerjakan')
            then '✅ 0070-1. selesai tersimpan dengan hasil & tercatat di log'
            else '❌ 0070-1. selesai tidak tersimpan benar' end as "0070-1";

-- ── 2 & 3. Tunda → tunda → naik ─────────────────────────────────────────────
select public.todo_act('d7090000-0000-0000-0000-000000000009','k:tunda','snooze','belum_sempat') ->> 'result' as r1 \gset
select case when :'r1' = 'snoozed'
              and (select status = 'snoozed' and snooze_count = 1
                          and snoozed_until between now() + interval '6 days 23 hours' and now() + interval '7 days 1 minute'
                          and snoozed_by_name = 'editor70@contoh.com'   -- tanpa nama → email
                     from public.todo_states where todo_key = 'k:tunda')
            then '✅ 0070-2. tunda menyembunyikan 7 hari & menghitung tunda'
            else '❌ 0070-2. tunda salah' end as "0070-2";
select public.todo_act('d7090000-0000-0000-0000-000000000009','k:tunda','snooze','menunggu_data') ->> 'result' as r2 \gset
select public.todo_act('d7090000-0000-0000-0000-000000000009','k:tunda','snooze','belum_sempat') ->> 'result' as r3 \gset
select case when :'r2' = 'snoozed' and :'r3' = 'escalated'
              and (select status = 'active' and snoozed_until is null and escalated_at is not null and snooze_count = 3
                     from public.todo_states where todo_key = 'k:tunda')
              and (select string_agg(action, ',' order by id) = 'tunda,tunda,naik' from public.todo_log where todo_key = 'k:tunda')
            then '✅ 0070-3. tunda ke-3 oleh editor naik ke Owner & tetap tampil'
            else '❌ 0070-3. eskalasi salah' end as "0070-3";

-- ── 4. Sesudah naik ─────────────────────────────────────────────────────────
select pg_temp.expect_error(
  $$select public.todo_act('d7090000-0000-0000-0000-000000000009','k:tunda','snooze','belum_sempat')$$,
  'owner only') as "0070-4a. editor menunda to-do yang sudah naik";
set test.uid = 'd7000000-0000-0000-0000-000000000001';
select public.todo_act('d7090000-0000-0000-0000-000000000009','k:tunda','snooze','menunggu_client') ->> 'result' as o1 \gset
select case when :'o1' = 'snoozed'
              and (select status = 'snoozed' and escalated_at is not null from public.todo_states where todo_key = 'k:tunda')
            then '✅ 0070-4. owner boleh menunda to-do yang sudah naik'
            else '❌ 0070-4. owner gagal menunda' end as "0070-4";

-- ── 5. Owner tak pernah naik ────────────────────────────────────────────────
select public.todo_act('d7090000-0000-0000-0000-000000000009','k:owner','snooze','belum_sempat') is not null as _a \gset
select public.todo_act('d7090000-0000-0000-0000-000000000009','k:owner','snooze','belum_sempat') is not null as _b \gset
select public.todo_act('d7090000-0000-0000-0000-000000000009','k:owner','snooze','belum_sempat') ->> 'result' as o3 \gset
select case when :'o3' = 'snoozed'
              and (select escalated_at is null and snooze_count = 3 from public.todo_states where todo_key = 'k:owner')
            then '✅ 0070-5. tunda ke-3 oleh owner tetap tunda biasa'
            else '❌ 0070-5. owner ikut naik' end as "0070-5";

-- ── 6. Hak ──────────────────────────────────────────────────────────────────
set test.uid = 'd7000000-0000-0000-0000-000000000003';
select case when (select count(*) from public.todo_states) = 3
            then '✅ 0070-6a. viewer bisa membaca keadaan to-do'
            else '❌ 0070-6a. viewer tak bisa membaca' end as "0070-6a";
select pg_temp.expect_error(
  $$select public.todo_act('d7090000-0000-0000-0000-000000000009','k:viewer','resolve','dikerjakan')$$,
  'not authorized') as "0070-6b. viewer bertindak";
set test.uid = 'd7000000-0000-0000-0000-000000000004';
select case when (select count(*) from public.todo_states) = 0 and (select count(*) from public.todo_log) = 0
            then '✅ 0070-6c. orang luar melihat 0 baris'
            else '❌ 0070-6c. BOCOR ke orang luar' end as "0070-6c";
select pg_temp.expect_error(
  $$select public.todo_act('d7090000-0000-0000-0000-000000000009','k:luar','resolve','dikerjakan')$$,
  'not authorized') as "0070-6d. orang luar bertindak";
set test.uid = 'd7000000-0000-0000-0000-000000000002';
select pg_temp.expect_error(
  $$insert into public.todo_states (workspace_id, todo_key, status)
    values ('d7090000-0000-0000-0000-000000000009','k:langsung','resolved')$$,
  'permission denied') as "0070-6e. tulis langsung ke tabel";
select pg_temp.expect_error(
  $$update public.todo_states set escalated_at = null where todo_key = 'k:tunda'$$,
  'permission denied') as "0070-6f. hapus eskalasi langsung";
reset role; set role anon;
select pg_temp.expect_error(
  $$select public.todo_act('d7090000-0000-0000-0000-000000000009','k:anon','resolve','dikerjakan')$$,
  'permission denied') as "0070-6g. anon";
reset role;
