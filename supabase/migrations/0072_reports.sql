-- ============================================================================
-- Report (fase 1) — dokumen A4 Bulanan Toko & Iklan GMV Max per workspace.
--
-- Satu baris = satu report. Angkanya SNAPSHOT: dihitung sekali di browser saat
-- report dibuat (src/utils/reportSnapshot.js) lalu disimpan utuh di `snapshot`.
-- Report lama tidak berubah walau data sumbernya (Performa Toko, GMV Max,
-- Next To-do) diperbarui. Yang boleh berubah sesudahnya hanya teks tim
-- (`texts`), pilihan halaman (`show`), nama, status, dan link baca-saja.
--
--   status   draft → final ("dikunci"). Teks & halaman hanya bisa diubah selagi
--            draft. Link baca-saja hanya membuka report berstatus final; report
--            yang dibuka kuncinya lagi otomatis tak bisa dibuka lewat link-nya
--            sampai dikunci lagi (tokennya tetap, jadi link lama hidup kembali).
--   share_token  32 hex acak; null = tak dibagikan. Dicabut = null.
--
-- Hak (sama dengan 0070/0071): anggota workspace MEMBACA; tak seorang pun menulis
-- langsung. Semua penulisan lewat RPC security definer yang memeriksa
-- can_ws_write (owner/editor; viewer hanya membaca). `snapshot` dijaga trigger:
-- sekali tersimpan tak bisa diubah, bahkan oleh service_role.
--
-- Akses publik: report_public(token) — satu-satunya pintu untuk anon. Hanya
-- mengembalikan isi snapshot + teks tim dari report final yang tokennya cocok.
-- Email tak pernah keluar: nama penyusun berbentuk email dikosongkan (saat
-- simpan & saat dibaca publik); nama PIC di snapshot disamarkan di browser
-- (utils/reportSnapshot.js) karena todo_log 0070 memakai email sebagai cadangan.
--
-- Jalankan SETELAH 0071. Aman diulang. Supabase → SQL Editor.
-- ============================================================================

begin;

create table if not exists public.reports (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  report_type     text not null check (report_type in ('store_monthly', 'ads_gmvmax')),
  name            text not null check (length(btrim(name)) between 1 and 200),
  period_start    date not null,
  period_end      date not null,
  period_label    text not null default '',
  status          text not null default 'draft' check (status in ('draft', 'final')),
  snapshot        jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  texts           jsonb not null default '{}'::jsonb check (jsonb_typeof(texts) = 'object'),
  show            jsonb not null default '{}'::jsonb check (jsonb_typeof(show) = 'object'),
  share_token     text unique check (share_token is null or share_token ~ '^[0-9a-f]{32}$'),
  created_by      uuid,
  created_by_name text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  finalized_at    timestamptz,
  check (period_end >= period_start)
);
create index if not exists reports_ws_created on public.reports (workspace_id, created_at desc);

-- ── Snapshot beku ───────────────────────────────────────────────────────────
create or replace function public.reports_freeze_snapshot() returns trigger
language plpgsql as $$
begin
  if new.snapshot is distinct from old.snapshot then
    raise exception 'snapshot is frozen';
  end if;
  if new.workspace_id <> old.workspace_id or new.report_type <> old.report_type
     or new.period_start <> old.period_start or new.period_end <> old.period_end then
    raise exception 'report period is frozen';
  end if;
  return new;
end $$;
drop trigger if exists reports_freeze_snapshot on public.reports;
create trigger reports_freeze_snapshot before update on public.reports
  for each row execute function public.reports_freeze_snapshot();

-- ── Hak: anggota membaca, tak seorang pun menulis langsung ──────────────────
alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;
grant all on public.reports to service_role;

drop policy if exists reports_member_read on public.reports;
create policy reports_member_read on public.reports
  for select to authenticated using (public.is_ws_member(workspace_id));

-- Baris report yang boleh ditulis pemanggil; melempar bila tidak.
create or replace function public.report_row_for_write(p_id uuid) returns public.reports
language plpgsql security definer set search_path = public as $$
declare
  r public.reports;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select * into r from public.reports where id = p_id for update;
  if not found or not public.can_ws_write(r.workspace_id) then raise exception 'not authorized'; end if;
  return r;
end $$;

-- ── Buat report (draft) ─────────────────────────────────────────────────────
create or replace function public.report_create(
  p_ws uuid, p_type text, p_name text, p_start date, p_end date, p_label text,
  p_snapshot jsonb, p_show jsonb default '{}'::jsonb, p_by_name text default ''
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  who text;
  new_id uuid;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_ws is null or not public.can_ws_write(p_ws) then raise exception 'not authorized'; end if;
  if p_type not in ('store_monthly', 'ads_gmvmax') then raise exception 'invalid type'; end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then raise exception 'invalid period'; end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object' then raise exception 'invalid snapshot'; end if;
  -- Batas ukuran: lampiran dibatasi 500 baris per tabel di penyusun snapshot.
  if pg_column_size(p_snapshot) > 4 * 1024 * 1024 then raise exception 'snapshot too large'; end if;

  -- TANPA cadangan email (beda dengan todo_act 0070): nama penyusun ikut tampil
  -- di link publik, jadi email akun tim tak boleh pernah tersimpan di sini.
  who := left(btrim(coalesce(p_by_name, '')), 120);
  if who like '%@%' then who := ''; end if;
  insert into public.reports (workspace_id, report_type, name, period_start, period_end, period_label,
                              snapshot, show, created_by, created_by_name)
  values (p_ws, p_type, left(btrim(coalesce(p_name, '')), 200), p_start, p_end, left(coalesce(p_label, ''), 120),
          p_snapshot, coalesce(p_show, '{}'::jsonb), uid, who)
  returning id into new_id;
  return new_id;
end $$;

-- ── Ubah teks tim / halaman / nama (hanya draft) ────────────────────────────
create or replace function public.report_update(
  p_id uuid, p_name text default null, p_texts jsonb default null, p_show jsonb default null
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r public.reports;
begin
  r := public.report_row_for_write(p_id);
  if r.status <> 'draft' then raise exception 'report is final'; end if;
  if p_texts is not null and (jsonb_typeof(p_texts) <> 'object' or pg_column_size(p_texts) > 200 * 1024) then
    raise exception 'invalid texts';
  end if;
  if p_show is not null and jsonb_typeof(p_show) <> 'object' then raise exception 'invalid show'; end if;
  if p_name is not null and length(btrim(p_name)) not between 1 and 200 then raise exception 'invalid name'; end if;
  update public.reports set
    name = coalesce(btrim(p_name), name),
    texts = coalesce(p_texts, texts),
    show = coalesce(p_show, show),
    updated_at = now()
  where id = p_id;
  return true;
end $$;

-- ── Kunci (final) / buka kunci (draft) ──────────────────────────────────────
create or replace function public.report_set_status(p_id uuid, p_status text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r public.reports;
begin
  if p_status not in ('draft', 'final') then raise exception 'invalid status'; end if;
  r := public.report_row_for_write(p_id);
  update public.reports set
    status = p_status,
    finalized_at = case when p_status = 'final' then now() else null end,
    updated_at = now()
  where id = p_id;
  return true;
end $$;

-- ── Link baca-saja: buat (atau kembalikan yang ada) / cabut ─────────────────
-- gen_random_uuid (inti Postgres ≥ 13) dipakai sebagai sumber acak: 122 bit,
-- tak bergantung pada schema tempat pgcrypto dipasang.
create or replace function public.report_share(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  r public.reports;
  tok text;
begin
  r := public.report_row_for_write(p_id);
  if r.status <> 'final' then raise exception 'report must be final'; end if;
  if r.share_token is not null then return r.share_token; end if;
  tok := replace(gen_random_uuid()::text, '-', '');
  update public.reports set share_token = tok, updated_at = now() where id = p_id;
  return tok;
end $$;

create or replace function public.report_unshare(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r public.reports;
begin
  r := public.report_row_for_write(p_id);
  update public.reports set share_token = null, updated_at = now() where id = p_id;
  return true;
end $$;

-- ── Hapus ───────────────────────────────────────────────────────────────────
create or replace function public.report_delete(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r public.reports;
begin
  r := public.report_row_for_write(p_id);
  delete from public.reports where id = p_id;
  return true;
end $$;

-- ── Pintu publik (anon) ─────────────────────────────────────────────────────
-- Hanya isi yang memang untuk brand: nama, jenis, periode, snapshot, teks tim,
-- halaman tampil, penyusun, waktu kunci. Tak ada id workspace/report/pengguna.
create or replace function public.report_public(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r public.reports;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{32}$' then raise exception 'invalid token'; end if;
  select * into r from public.reports where share_token = p_token and status = 'final';
  if not found then raise exception 'invalid token'; end if;
  return jsonb_build_object(
    'name', r.name, 'report_type', r.report_type, 'period_label', r.period_label,
    'snapshot', r.snapshot, 'texts', r.texts, 'show', r.show,
    -- Lapis kedua: nama berbentuk email tak pernah keluar ke publik.
    'created_by_name', case when r.created_by_name like '%@%' then '' else r.created_by_name end,
    'finalized_at', r.finalized_at
  );
end $$;

revoke all on function public.report_row_for_write(uuid) from public, anon, authenticated;
revoke all on function public.report_create(uuid, text, text, date, date, text, jsonb, jsonb, text) from public, anon;
revoke all on function public.report_update(uuid, text, jsonb, jsonb) from public, anon;
revoke all on function public.report_set_status(uuid, text) from public, anon;
revoke all on function public.report_share(uuid) from public, anon;
revoke all on function public.report_unshare(uuid) from public, anon;
revoke all on function public.report_delete(uuid) from public, anon;
revoke all on function public.report_public(text) from public;
grant execute on function public.report_create(uuid, text, text, date, date, text, jsonb, jsonb, text) to authenticated, service_role;
grant execute on function public.report_update(uuid, text, jsonb, jsonb) to authenticated, service_role;
grant execute on function public.report_set_status(uuid, text) to authenticated, service_role;
grant execute on function public.report_share(uuid) to authenticated, service_role;
grant execute on function public.report_unshare(uuid) to authenticated, service_role;
grant execute on function public.report_delete(uuid) to authenticated, service_role;
grant execute on function public.report_public(text) to anon, authenticated, service_role;

commit;
