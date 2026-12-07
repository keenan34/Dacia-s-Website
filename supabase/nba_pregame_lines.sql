-- Pre-game NBA prop line snapshots so finished slates grade against exact pre-game book lines
-- Run this once in your Supabase SQL Editor.

create table if not exists public.nba_pregame_lines (
  slate_date text primary key,
  lines jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.nba_pregame_lines enable row level security;

drop policy if exists "Anyone can read nba pregame lines" on public.nba_pregame_lines;
create policy "Anyone can read nba pregame lines"
  on public.nba_pregame_lines for select
  using (true);

drop policy if exists "Anyone can insert nba pregame lines" on public.nba_pregame_lines;
create policy "Anyone can insert nba pregame lines"
  on public.nba_pregame_lines for insert
  with check (true);

drop policy if exists "Anyone can update nba pregame lines" on public.nba_pregame_lines;
create policy "Anyone can update nba pregame lines"
  on public.nba_pregame_lines for update
  using (true)
  with check (true);
