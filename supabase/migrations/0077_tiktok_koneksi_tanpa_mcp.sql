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
