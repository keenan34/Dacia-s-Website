-- Daily cache for NBA 30-team Overall Defense & Position DvP (PG/SG/SF/PF/C) rankings
-- Run this once in your Supabase SQL Editor.

create table if not exists public.nba_defense_cache (
  cache_date text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.nba_defense_cache enable row level security;

drop policy if exists "Anyone can read nba defense cache" on public.nba_defense_cache;
create policy "Anyone can read nba defense cache"
  on public.nba_defense_cache for select
  using (true);

drop policy if exists "Anyone can insert nba defense cache" on public.nba_defense_cache;
create policy "Anyone can insert nba defense cache"
  on public.nba_defense_cache for insert
  with check (true);

drop policy if exists "Anyone can update nba defense cache" on public.nba_defense_cache;
create policy "Anyone can update nba defense cache"
  on public.nba_defense_cache for update
  using (true)
  with check (true);
