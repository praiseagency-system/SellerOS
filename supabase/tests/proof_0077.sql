-- Bukti 0077: baris koneksi tanpa token MCP bisa dibuat server, dan browser tetap
-- hanya boleh memilih akun/toko — tak bisa membuat baris atau menyentuh token.
\set ON_ERROR_STOP on
reset role;
create or replace function pg_temp.harus_ditolak(q text) returns text language plpgsql as $$
begin execute q; return '❌ TIDAK ditolak'; exception when insufficient_privilege then return '✅ ditolak'; end $$;
grant execute on function pg_temp.harus_ditolak(text) to authenticated;
insert into auth.users (id, email) values ('77777777-0000-0000-0000-000000000001', 'p77@test'),
  ('77777777-0000-0000-0000-000000000002', 'p77-viewer@test'), ('77777777-0000-0000-0000-000000000003', 'p77-luar@test') on conflict do nothing;
insert into public.workspaces (id, user_id, name) values
  ('77777777-1111-0000-0000-000000000001', '77777777-0000-0000-0000-000000000001', 'P77'),
  ('77777777-1111-0000-0000-000000000002', '77777777-0000-0000-0000-000000000001', 'P77b');
insert into public.workspace_members (workspace_id, user_id, role)
values ('77777777-1111-0000-0000-000000000001', '77777777-0000-0000-0000-000000000002', 'viewer');

set role service_role;
insert into public.tiktok_connections (workspace_id) values ('77777777-1111-0000-0000-000000000001');
insert into public.tiktok_api_connections (workspace_id, app_id, access_token, is_active)
values ('77777777-1111-0000-0000-000000000001', 'app', 'tok', true);
reset role;

set role authenticated;
set test.uid = '77777777-0000-0000-0000-000000000001';
update public.tiktok_connections set advertiser_id = 'a', store_id = 's' where workspace_id = '77777777-1111-0000-0000-000000000001';
select case when store_id = 's' then '✅' else '❌' end || ' 0077-1 pilih toko di baris tanpa token MCP' as p
  from public.tiktok_connections where workspace_id = '77777777-1111-0000-0000-000000000001';
select pg_temp.harus_ditolak($$insert into public.tiktok_connections (workspace_id) values ('77777777-1111-0000-0000-000000000002')$$) || ' 0077-2 browser membuat baris koneksi' as p;
select pg_temp.harus_ditolak($$select access_token from public.tiktok_api_connections$$) || ' 0077-3 browser membaca token API resmi' as p;
select pg_temp.harus_ditolak($$update public.tiktok_api_connections set is_active = false$$) || ' 0077-4 browser mengubah koneksi API resmi' as p;
set test.uid = '77777777-0000-0000-0000-000000000002';
select case when count(*) = 1 then '✅' else '❌' end || ' 0077-5 anggota melihat status koneksi' as p from public.tiktok_api_connections where is_active;
select pg_temp.harus_ditolak($$select advertiser_ids from public.tiktok_api_connections$$) || ' 0077-5b anggota membaca daftar akun iklan' as p;
set test.uid = '77777777-0000-0000-0000-000000000003';
select case when count(*) = 0 then '✅' else '❌' end || ' 0077-6 orang luar tak melihat apa pun' as p from public.tiktok_api_connections where is_active;
reset role;
reset test.uid;
