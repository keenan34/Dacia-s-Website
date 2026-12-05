-- Dacia's Disciples — Secret Santa Planning & Availability Schema
-- Run in Supabase SQL Editor with Role set to "postgres".

create table if not exists public.secret_santa_events (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Secret Santa 2026',
  budget_label text not null default '$30 - $50',
  location_note text not null default 'TBD',
  window_start date not null default '2026-12-06',
  window_end date not null default '2026-12-31',
  locked_date date,
  locked_slot text check (locked_slot is null or locked_slot in ('all_day', 'afternoon', 'evening')),
  status text not null default 'planning' check (status in ('planning', 'locked', 'drawn', 'completed')),
  created_at timestamptz not null default now(),
  check (window_end >= window_start)
);

create table if not exists public.secret_santa_participants (
  event_id uuid not null references public.secret_santa_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  wishlist text not null default '',
  joined_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.secret_santa_availability (
  event_id uuid not null references public.secret_santa_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  available_date date not null,
  slot text not null default 'all_day' check (slot in ('all_day', 'afternoon', 'evening')),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id, available_date)
);

alter table public.secret_santa_events enable row level security;
alter table public.secret_santa_participants enable row level security;
alter table public.secret_santa_availability enable row level security;

-- Events RLS
drop policy if exists "Approved members can view secret santa events" on public.secret_santa_events;
create policy "Approved members can view secret santa events"
  on public.secret_santa_events
  for select
  to authenticated
  using (public.is_approved());

drop policy if exists "Admins can manage secret santa events" on public.secret_santa_events;
create policy "Admins can manage secret santa events"
  on public.secret_santa_events
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Participants RLS
drop policy if exists "Approved members can view secret santa participants" on public.secret_santa_participants;
create policy "Approved members can view secret santa participants"
  on public.secret_santa_participants
  for select
  to authenticated
  using (public.is_approved());

drop policy if exists "Approved members can manage own participation" on public.secret_santa_participants;
create policy "Approved members can manage own participation"
  on public.secret_santa_participants
  for insert
  to authenticated
  with check (public.is_approved() and auth.uid() = user_id);

drop policy if exists "Approved members can update own participation" on public.secret_santa_participants;
create policy "Approved members can update own participation"
  on public.secret_santa_participants
  for update
  to authenticated
  using (public.is_approved() and auth.uid() = user_id)
  with check (public.is_approved() and auth.uid() = user_id);

drop policy if exists "Approved members can leave secret santa" on public.secret_santa_participants;
create policy "Approved members can leave secret santa"
  on public.secret_santa_participants
  for delete
  to authenticated
  using (public.is_approved() and (auth.uid() = user_id or public.is_admin()));

-- Availability RLS
drop policy if exists "Approved members can view availability" on public.secret_santa_availability;
create policy "Approved members can view availability"
  on public.secret_santa_availability
  for select
  to authenticated
  using (public.is_approved());

drop policy if exists "Approved members can insert own availability" on public.secret_santa_availability;
create policy "Approved members can insert own availability"
  on public.secret_santa_availability
  for insert
  to authenticated
  with check (public.is_approved() and auth.uid() = user_id);

drop policy if exists "Approved members can update own availability" on public.secret_santa_availability;
create policy "Approved members can update own availability"
  on public.secret_santa_availability
  for update
  to authenticated
  using (public.is_approved() and auth.uid() = user_id)
  with check (public.is_approved() and auth.uid() = user_id);

drop policy if exists "Approved members can delete own availability" on public.secret_santa_availability;
create policy "Approved members can delete own availability"
  on public.secret_santa_availability
  for delete
  to authenticated
  using (public.is_approved() and (auth.uid() = user_id or public.is_admin()));

-- Seed a default event if none exists yet
insert into public.secret_santa_events (
  title,
  budget_label,
  location_note,
  window_start,
  window_end,
  status
)
select
  'Secret Santa 2026',
  '$30 - $50',
  'TBD',
  '2026-12-06',
  '2026-12-31',
  'planning'
where not exists (select 1 from public.secret_santa_events);
