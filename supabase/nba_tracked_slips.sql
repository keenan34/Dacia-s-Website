-- Personal NBA Prop Slip Tracker (auto-graded via ESPN final box scores)
-- Run this once in your Supabase SQL Editor.

create table if not exists public.nba_tracked_slips (
  id text primary key,
  slate_date text not null,
  projected_odds integer,
  legs jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.nba_tracked_slips enable row level security;

drop policy if exists "Anyone can read nba tracked slips" on public.nba_tracked_slips;
create policy "Anyone can read nba tracked slips"
  on public.nba_tracked_slips for select
  using (true);

drop policy if exists "Anyone can insert nba tracked slips" on public.nba_tracked_slips;
create policy "Anyone can insert nba tracked slips"
  on public.nba_tracked_slips for insert
  with check (true);

drop policy if exists "Anyone can update nba tracked slips" on public.nba_tracked_slips;
create policy "Anyone can update nba tracked slips"
  on public.nba_tracked_slips for update
  using (true)
  with check (true);

drop policy if exists "Anyone can delete nba tracked slips" on public.nba_tracked_slips;
create policy "Anyone can delete nba tracked slips"
  on public.nba_tracked_slips for delete
  using (true);
