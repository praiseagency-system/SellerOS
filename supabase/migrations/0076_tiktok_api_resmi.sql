-- ============================================================================
-- 0076 — Koneksi TikTok Marketing API RESMI per workspace.
--
-- Tabel terpisah dari tiktok_connections (MCP) supaya keduanya bisa hidup
-- berdampingan: sambungkan → bandingkan angkanya → baru aktifkan (is_active).
-- Selama is_active = false, semua jalur tetap memakai MCP.
--
-- Token resmi TIDAK kedaluwarsa, jadi browser tak boleh bisa membacanya sama
-- sekali: authenticated hanya mendapat kolom non-rahasia, tanpa hak tulis.
-- ============================================================================
begin;

create table if not exists public.tiktok_api_connections (
  workspace_id   uuid primary key references public.workspaces (id) on delete cascade,
  app_id         text not null,
  access_token   text not null,
  scope          jsonb,
  advertiser_ids text[] not null default '{}',
  is_active      boolean not null default false,
  connected_at   timestamptz not null default now(),
  activated_at   timestamptz
);

alter table public.tiktok_api_connections enable row level security;

revoke all on public.tiktok_api_connections from anon, authenticated;
grant select (workspace_id, app_id, scope, advertiser_ids, is_active, connected_at, activated_at)
  on public.tiktok_api_connections to authenticated;
grant all on public.tiktok_api_connections to service_role;

drop policy if exists tiktok_api_connections_owner_read on public.tiktok_api_connections;
create policy tiktok_api_connections_owner_read on public.tiktok_api_connections
  for select to authenticated using (
    exists (select 1 from public.workspaces w
            where w.id = workspace_id and w.user_id = auth.uid())
  );

commit;
