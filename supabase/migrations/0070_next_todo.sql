-- ============================================================================
-- Next To-do — keadaan & catatan kerja to-do per workspace (fase 1: Iklan & Campaign).
--
-- To-do-nya sendiri TIDAK disimpan: ia dihitung di browser dari aturan yang
-- sudah ada (AI Insight, Campaign Pricing) — src/utils/nextTodo.js. Kuncinya
-- memuat kondisi pemicunya (mis. ember ROAS & belanja video), jadi begitu
-- kondisinya berubah kunci lama tak dihitung lagi dan to-do hilang sendiri.
-- Yang disimpan di sini hanya apa yang DIPUTUSKAN orang atas kunci itu.
--
--   todo_states  satu baris per kunci: keadaan TERAKHIR (tunda / selesai / naik)
--   todo_log     hanya bertambah: satu baris per Selesai / Tunda / Naik ke Owner
--
-- Aturan (sama dengan Next to-do Pikat):
--   • Selesai wajib menyebut hasil, Tunda wajib menyebut alasan.
--   • Tunda menyembunyikan to-do 7 hari.
--   • Tunda ke-3 oleh non-owner TIDAK menyembunyikan: to-do naik ke Owner
--     (escalated_at) dan tetap tampil sampai Owner menyelesaikan/menundanya.
--   • To-do yang sudah naik hanya boleh ditunda Owner.
-- Aturan itu dijaga di SATU tempat, RPC todo_act() di bawah, bukan di browser:
-- tabelnya hanya bisa DIBACA anggota; semua penulisan lewat RPC supaya hitungan
-- tunda tak bisa dilompati dan dua orang yang menekan bersamaan tak saling timpa
-- (baris dikunci FOR UPDATE).
--
-- Peran: owner = "Owner/Admin" di Pikat; owner & editor boleh bertindak
-- (can_ws_write, 0052); viewer hanya membaca.
--
-- Jalankan SETELAH 0069. Aman diulang. Supabase → SQL Editor.
-- ============================================================================

begin;

create table if not exists public.todo_states (
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  todo_key         text not null check (length(todo_key) between 1 and 300),
  status           text not null default 'active' check (status in ('active', 'snoozed', 'resolved')),
  snoozed_until    timestamptz,
  snooze_count     integer not null default 0,
  snooze_reason    text not null default '',
  snoozed_by       uuid,
  snoozed_by_name  text not null default '',
  escalated_at     timestamptz,
  resolved_at      timestamptz,
  resolved_by      uuid,
  resolved_by_name text not null default '',
  outcome          text not null default '',
  -- Snapshot label: to-do dihitung on-the-fly, jadi judulnya disimpan saat aksi.
  title            text not null default '',
  tab              text not null default '',          -- iklan | campaign
  kind             text not null default '',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (workspace_id, todo_key)
);
create index if not exists todo_states_ws_status on public.todo_states (workspace_id, status);

create table if not exists public.todo_log (
  id           bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  todo_key     text not null,
  user_id      uuid,
  user_name    text not null default '',
  action       text not null check (action in ('selesai', 'tunda', 'naik')),
  detail       text not null default '',               -- hasil (selesai) / alasan (tunda, naik)
  title        text not null default '',
  tab          text not null default '',
  kind         text not null default '',
  created_at   timestamptz not null default now()
);
create index if not exists todo_log_ws_created on public.todo_log (workspace_id, created_at desc);
create index if not exists todo_log_ws_key on public.todo_log (workspace_id, todo_key);

-- ── Hak: anggota membaca, tak seorang pun menulis langsung ──────────────────
alter table public.todo_states enable row level security;
alter table public.todo_log    enable row level security;
revoke all on public.todo_states from anon, authenticated;
revoke all on public.todo_log    from anon, authenticated;
grant select on public.todo_states to authenticated;
grant select on public.todo_log    to authenticated;
grant all on public.todo_states to service_role;
grant all on public.todo_log    to service_role;

drop policy if exists todo_states_member_read on public.todo_states;
create policy todo_states_member_read on public.todo_states
  for select to authenticated using (public.is_ws_member(workspace_id));
drop policy if exists todo_log_member_read on public.todo_log;
create policy todo_log_member_read on public.todo_log
  for select to authenticated using (public.is_ws_member(workspace_id));

-- ── Satu-satunya pintu tulis ─────────────────────────────────────────────────
-- p_action : 'resolve' (detail = hasil) | 'snooze' (detail = alasan)
-- Hasil   : jsonb { result: 'resolved' | 'snoozed' | 'escalated', state: {...} }
create or replace function public.todo_act(
  p_ws uuid, p_key text, p_action text, p_detail text,
  p_title text default '', p_tab text default '', p_kind text default '', p_name text default ''
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid     uuid := auth.uid();
  admin   boolean;
  who     text;
  st      public.todo_states;
  verdict text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_ws is null or not public.can_ws_write(p_ws) then raise exception 'not authorized'; end if;
  if coalesce(p_key, '') = '' or length(p_key) > 300 then raise exception 'invalid key'; end if;
  if p_action not in ('resolve', 'snooze') then raise exception 'invalid action'; end if;
  -- Hasil/alasan wajib dipilih: kode pendek dari daftar di src/utils/nextTodo.js.
  if coalesce(p_detail, '') !~ '^[a-z_]{1,40}$' then raise exception 'detail required'; end if;

  admin := public.is_ws_owner(p_ws);
  who := left(coalesce(nullif(btrim(p_name), ''), (select u.email from auth.users u where u.id = uid), ''), 120);

  insert into public.todo_states (workspace_id, todo_key) values (p_ws, p_key)
  on conflict (workspace_id, todo_key) do nothing;
  select * into st from public.todo_states
   where workspace_id = p_ws and todo_key = p_key for update;

  if p_action = 'resolve' then
    update public.todo_states set
      status = 'resolved', resolved_at = now(), resolved_by = uid, resolved_by_name = who,
      outcome = p_detail, snoozed_until = null,
      title = left(coalesce(p_title, ''), 300), tab = left(coalesce(p_tab, ''), 20), kind = left(coalesce(p_kind, ''), 60),
      updated_at = now()
    where workspace_id = p_ws and todo_key = p_key
    returning * into st;
    verdict := 'resolved';
  else
    -- Sama persis dengan putuskanTunda() di src/utils/nextTodo.js.
    if st.escalated_at is not null then
      if not admin then raise exception 'escalated: owner only'; end if;
      verdict := 'snoozed';
    elsif not admin and st.snooze_count + 1 >= 3 then
      verdict := 'escalated';
    else
      verdict := 'snoozed';
    end if;

    update public.todo_states set
      snooze_count = snooze_count + 1, snooze_reason = p_detail,
      snoozed_by = uid, snoozed_by_name = who,
      status = case when verdict = 'escalated' then 'active' else 'snoozed' end,
      snoozed_until = case when verdict = 'escalated' then null else now() + interval '7 days' end,
      escalated_at = case when verdict = 'escalated' then now() else escalated_at end,
      title = left(coalesce(p_title, ''), 300), tab = left(coalesce(p_tab, ''), 20), kind = left(coalesce(p_kind, ''), 60),
      updated_at = now()
    where workspace_id = p_ws and todo_key = p_key
    returning * into st;
  end if;

  insert into public.todo_log (workspace_id, todo_key, user_id, user_name, action, detail, title, tab, kind)
  values (p_ws, p_key, uid, who,
          case verdict when 'resolved' then 'selesai' when 'escalated' then 'naik' else 'tunda' end,
          p_detail, st.title, st.tab, st.kind);

  return jsonb_build_object('result', verdict, 'state', to_jsonb(st));
end $$;

revoke all on function public.todo_act(uuid, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.todo_act(uuid, text, text, text, text, text, text, text) to authenticated, service_role;

commit;
