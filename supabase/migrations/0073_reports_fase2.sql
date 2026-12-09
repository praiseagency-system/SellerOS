-- ============================================================================
-- Report fase 2 — dua jenis report baru. ADITIF (di atas 0072).
--
--   store_custom  Toko periode bebas (rentang tanggal, dibanding rentang sama
--                 panjang sebelumnya)
--   campaign      Hasil aktual satu campaign (SKU campaign di periode efektifnya,
--                 dibanding hari yang sama banyaknya sebelum campaign)
--
-- Yang berubah hanya daftar jenis yang diterima: check constraint
-- reports.report_type dan validasi di report_create. Hak, RLS, trigger pembeku
-- snapshot, link publik — semuanya tetap dari 0072.
--
-- Jalankan SETELAH 0072. Aman diulang. Supabase → SQL Editor.
-- ============================================================================

begin;

alter table public.reports drop constraint if exists reports_report_type_check;
alter table public.reports add constraint reports_report_type_check
  check (report_type in ('store_monthly', 'store_custom', 'ads_gmvmax', 'campaign'));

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
  if p_type not in ('store_monthly', 'store_custom', 'ads_gmvmax', 'campaign') then raise exception 'invalid type'; end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then raise exception 'invalid period'; end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object' then raise exception 'invalid snapshot'; end if;
  if pg_column_size(p_snapshot) > 4 * 1024 * 1024 then raise exception 'snapshot too large'; end if;

  -- TANPA cadangan email (lihat 0072): nama penyusun ikut tampil di link publik.
  who := left(btrim(coalesce(p_by_name, '')), 120);
  if who like '%@%' then who := ''; end if;
  insert into public.reports (workspace_id, report_type, name, period_start, period_end, period_label,
                              snapshot, show, created_by, created_by_name)
  values (p_ws, p_type, left(btrim(coalesce(p_name, '')), 200), p_start, p_end, left(coalesce(p_label, ''), 120),
          p_snapshot, coalesce(p_show, '{}'::jsonb), uid, who)
  returning id into new_id;
  return new_id;
end $$;

revoke all on function public.report_create(uuid, text, text, date, date, text, jsonb, jsonb, text) from public, anon;
grant execute on function public.report_create(uuid, text, text, date, date, text, jsonb, jsonb, text) to authenticated, service_role;

commit;
