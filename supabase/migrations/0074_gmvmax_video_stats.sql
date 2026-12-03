-- ============================================================================
-- Statistik publik video TikTok (views, like, komentar, share, simpan, tanggal
-- unggah) — cache GLOBAL per video_id, sama seperti gmvmax_video_meta.
--
-- Kenapa tabel baru (bukan kolom di gmvmax_video_meta): cache meta boleh DIISI
-- user login mana pun (enrichment oEmbed berjalan di browser, lihat 0050), jadi
-- angka views di sana bisa dikarang. Statistik ini hanya ditulis pengambil
-- harian di server (scripts/video-stats-scrape.mjs, kunci service_role);
-- anggota hanya MEMBACA.
--
-- Dipakai: GMV Max → Performa Video → Brand Consideration (total views sejak
-- upload untuk video yang bukan dari kreator Pikat, mis. akun toko sendiri).
--
-- Jalankan SETELAH 0073. Aman diulang. Supabase → SQL Editor.
-- ============================================================================
begin;

create table if not exists public.gmvmax_video_stats (
  video_id   text primary key check (video_id ~ '^[0-9]{5,25}$'),
  views      bigint,
  likes      bigint,
  comments   bigint,
  shares     bigint,
  saves      bigint,
  posted_at  timestamptz,
  status     text not null default 'ok' check (status in ('ok', 'notfound', 'blocked', 'error')),
  fetched_at timestamptz not null default now()
);
create index if not exists gmvmax_video_stats_fetched on public.gmvmax_video_stats (fetched_at);

alter table public.gmvmax_video_stats enable row level security;
revoke all on public.gmvmax_video_stats from anon, authenticated;
grant select on public.gmvmax_video_stats to authenticated;
grant all on public.gmvmax_video_stats to service_role;

drop policy if exists gmvmax_video_stats_read on public.gmvmax_video_stats;
create policy gmvmax_video_stats_read on public.gmvmax_video_stats
  for select to authenticated using (true);

commit;
