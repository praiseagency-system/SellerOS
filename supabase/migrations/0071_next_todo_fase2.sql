-- ============================================================================
-- Next To-do fase 2 — "Tugas hari ini" & cek 7 hari. ADITIF (di atas 0070).
--
--   todo_daily              daftar "Tugas hari ini" yang DIBEKUKAN per orang per
--                           hari (WIB). Dasar angka "terlewat" di Rekap: tugas di
--                           daftar seseorang yang habis harinya tak ditangani.
--   todo_log.check_*        hasil cek 7 hari atas to-do yang diselesaikan:
--                           membaik | belum | tak_terukur ('' = belum dicek /
--                           menunggu data).
--   todo_states.recheck_note  terisi bila cek 7 hari bilang "belum": to-do
--                           dibuka lagi dengan catatan itu.
--
-- Sama dengan 0070: anggota hanya MEMBACA; penulisan lewat RPC.
--   todo_daily_save  menyimpan daftar MILIK SENDIRI hari itu, sekali (yang
--                    sudah ada dikembalikan apa adanya — daftar tak berubah
--                    saat sedang dikerjakan).
--   todo_check_save  menyimpan hasil cek sekali per log Selesai; "belum"
--                    membuka lagi to-do-nya (hanya bila masih berstatus selesai).
--
-- Jalankan SETELAH 0070. Aman diulang. Supabase → SQL Editor.
-- ============================================================================

begin;

alter table public.todo_states add column if not exists recheck_note text not null default '';

alter table public.todo_log add column if not exists check_result text not null default '';
alter table public.todo_log add column if not exists checked_at   timestamptz;
alter table public.todo_log add column if not exists value_before numeric;
alter table public.todo_log add column if not exists value_after  numeric;
do $$ begin
  alter table public.todo_log add constraint todo_log_check_result_chk
    check (check_result in ('', 'membaik', 'belum', 'tak_terukur'));
exception when duplicate_object then null; end $$;
create index if not exists todo_log_ws_check on public.todo_log (workspace_id, action, check_result);

create table if not exists public.todo_daily (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid not null,
  day          date not null,                         -- hari WIB
  tasks        jsonb not null default '[]'::jsonb
                 check (jsonb_typeof(tasks) = 'array' and jsonb_array_length(tasks) <= 20),
  created_at   timestamptz not null default now(),
  primary key (workspace_id, user_id, day)
);
create index if not exists todo_daily_ws_day on public.todo_daily (workspace_id, day desc);

alter table public.todo_daily enable row level security;
revoke all on public.todo_daily from anon, authenticated;
grant select on public.todo_daily to authenticated;
grant all on public.todo_daily to service_role;
drop policy if exists todo_daily_member_read on public.todo_daily;
create policy todo_daily_member_read on public.todo_daily
  for select to authenticated using (public.is_ws_member(workspace_id));

-- ── Daftar hari ini milik sendiri ───────────────────────────────────────────
create or replace function public.todo_daily_save(p_ws uuid, p_day date, p_tasks jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  got jsonb;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_ws is null or not public.can_ws_write(p_ws) then raise exception 'not authorized'; end if;
  if p_day is null or p_day not between current_date - 1 and current_date + 1 then raise exception 'invalid day'; end if;
  if jsonb_typeof(p_tasks) <> 'array' or jsonb_array_length(p_tasks) > 20 then raise exception 'invalid tasks'; end if;

  insert into public.todo_daily (workspace_id, user_id, day, tasks) values (p_ws, uid, p_day, p_tasks)
  on conflict (workspace_id, user_id, day) do nothing;
  select tasks into got from public.todo_daily where workspace_id = p_ws and user_id = uid and day = p_day;
  return got;
end $$;

-- ── Hasil cek 7 hari ────────────────────────────────────────────────────────
create or replace function public.todo_check_save(
  p_ws uuid, p_log_id bigint, p_result text,
  p_before numeric default null, p_after numeric default null, p_note text default ''
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  lg public.todo_log;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_ws is null or not public.can_ws_write(p_ws) then raise exception 'not authorized'; end if;
  if p_result not in ('membaik', 'belum', 'tak_terukur') then raise exception 'invalid result'; end if;

  update public.todo_log set
    check_result = p_result, checked_at = now(), value_before = p_before, value_after = p_after
  where id = p_log_id and workspace_id = p_ws and action = 'selesai' and check_result = ''
  returning * into lg;
  if not found then return false; end if;

  -- Belum membaik → buka lagi to-do-nya, kecuali sudah ada keputusan lebih baru.
  if p_result = 'belum' then
    update public.todo_states set
      status = 'active', recheck_note = left(coalesce(p_note, ''), 200), updated_at = now()
    where workspace_id = p_ws and todo_key = lg.todo_key and status = 'resolved'
      and resolved_at <= lg.created_at + interval '1 minute';
  end if;
  return true;
end $$;

-- Selesai lagi sesudah dibuka ulang → catatan cek lama dibuang.
create or replace function public.todo_states_clear_recheck() returns trigger
language plpgsql as $$
begin
  if new.status = 'resolved' and old.status <> 'resolved' then new.recheck_note := ''; end if;
  return new;
end $$;
drop trigger if exists todo_states_clear_recheck on public.todo_states;
create trigger todo_states_clear_recheck before update on public.todo_states
  for each row execute function public.todo_states_clear_recheck();

revoke all on function public.todo_daily_save(uuid, date, jsonb) from public, anon;
grant execute on function public.todo_daily_save(uuid, date, jsonb) to authenticated, service_role;
revoke all on function public.todo_check_save(uuid, bigint, text, numeric, numeric, text) from public, anon;
grant execute on function public.todo_check_save(uuid, bigint, text, numeric, numeric, text) to authenticated, service_role;

commit;
