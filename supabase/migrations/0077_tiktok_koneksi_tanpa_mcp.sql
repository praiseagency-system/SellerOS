-- ============================================================================
-- Toko baru disambungkan HANYA lewat Marketing API resmi (tiktok_api_connections).
--
-- tiktok_connections tetap jadi tempat pilihan akun iklan & toko — worker, Pikat,
-- dan aksi tulis membacanya — tapi barisnya kini boleh lahir TANPA token MCP.
-- Aditif: baris lama tak berubah. Jalankan SEBELUM kode barunya live.
-- ============================================================================
alter table public.tiktok_connections
  alter column client_id    drop not null,
  alter column access_token drop not null,
  alter column expires_at   drop not null;

-- Anggota tim boleh melihat STATUS koneksi (bukan tokennya: kolomnya tak di-grant),
-- sama seperti tiktok_connections sejak 0053. Menulis tetap hanya server.
drop policy if exists tiktok_api_connections_owner_read on public.tiktok_api_connections;
drop policy if exists tiktok_api_connections_member_read on public.tiktok_api_connections;
create policy tiktok_api_connections_member_read on public.tiktok_api_connections
  for select to authenticated using (public.is_ws_member(workspace_id));

-- Satu login TikTok mengizinkan akun iklan BANYAK toko; anggota satu toko tak perlu
-- melihat daftarnya. Yang terbaca browser cukup status.
revoke select on public.tiktok_api_connections from authenticated;
revoke select (app_id, scope, advertiser_ids) on public.tiktok_api_connections from authenticated;
grant select (workspace_id, is_active, connected_at, activated_at) on public.tiktok_api_connections to authenticated;
