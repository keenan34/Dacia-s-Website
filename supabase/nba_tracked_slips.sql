-- Personal NBA Prop Slip Tracker scoped per logged-in user (syncs across PC & phone)
-- Run this once in your Supabase SQL Editor.

create table if not exists public.nba_tracked_slips (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  slate_date text not null,
  projected_odds integer,
  legs jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists nba_tracked_slips_user_idx
  on public.nba_tracked_slips (user_id, created_at desc);

alter table public.nba_tracked_slips enable row level security;

drop policy if exists "Users can read own nba tracked slips" on public.nba_tracked_slips;
create policy "Users can read own nba tracked slips"
  on public.nba_tracked_slips for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own nba tracked slips" on public.nba_tracked_slips;
create policy "Users can insert own nba tracked slips"
  on public.nba_tracked_slips for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own nba tracked slips" on public.nba_tracked_slips;
create policy "Users can update own nba tracked slips"
  on public.nba_tracked_slips for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own nba tracked slips" on public.nba_tracked_slips;
create policy "Users can delete own nba tracked slips"
  on public.nba_tracked_slips for delete
  using (auth.uid() = user_id);
