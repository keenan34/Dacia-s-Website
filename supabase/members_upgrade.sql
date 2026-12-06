-- Dacia's Disciples — Members Upgrade (Bio, Custom Titles, Social Links)
-- Run in Supabase SQL Editor with Role set to "postgres".

alter table public.profiles
  add column if not exists bio text not null default '';

alter table public.profiles
  add column if not exists custom_title text not null default '';

alter table public.profiles
  add column if not exists socials jsonb not null default '{}'::jsonb;

-- Keep custom_title admin-only while allowing members to edit bio, socials, username, display_name, avatar_url
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and approved = (select p.approved from public.profiles p where p.id = auth.uid())
    and custom_title = (select p.custom_title from public.profiles p where p.id = auth.uid())
  );
