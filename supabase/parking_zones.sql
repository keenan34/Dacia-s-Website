-- Shared Chicago Permit Parking Zone Hours for /parking
-- Run this once in your Supabase SQL Editor.

create table if not exists public.parking_zone_hours (
  zone text primary key,
  rule jsonb not null,
  source text not null default 'Street sign',
  verified_date text not null,
  updated_at timestamptz not null default now()
);

alter table public.parking_zone_hours enable row level security;

drop policy if exists "Anyone can read parking zone hours" on public.parking_zone_hours;
create policy "Anyone can read parking zone hours"
  on public.parking_zone_hours for select
  using (true);

drop policy if exists "Anyone can insert parking zone hours" on public.parking_zone_hours;
create policy "Anyone can insert parking zone hours"
  on public.parking_zone_hours for insert
  with check (true);

drop policy if exists "Anyone can update parking zone hours" on public.parking_zone_hours;
create policy "Anyone can update parking zone hours"
  on public.parking_zone_hours for update
  using (true)
  with check (true);

drop policy if exists "Anyone can delete parking zone hours" on public.parking_zone_hours;
create policy "Anyone can delete parking zone hours"
  on public.parking_zone_hours for delete
  using (true);
