-- ============================================================================
-- VISION BOARD 2027 — database schema
-- Run this whole file once in Supabase → SQL Editor → New query → Run.
-- Then run 002_seed.sql (after editing the two email addresses in it).
-- ============================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Who is allowed in. Only e-mails listed here can ever get an account:
-- the signup trigger below rejects everyone else, even if public signups
-- are accidentally left on.
-- ---------------------------------------------------------------------------
create table if not exists public.allowed_members (
  email        text primary key,
  display_name text not null,
  theme        text not null check (theme in ('blue', 'green'))
);
alter table public.allowed_members enable row level security;
-- (no policies: nobody can read or change this table from the browser)

-- ---------------------------------------------------------------------------
-- Profiles (one per person)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  email        text not null,
  display_name text not null,
  theme        text not null check (theme in ('blue', 'green')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare m public.allowed_members;
begin
  select * into m from public.allowed_members where lower(email) = lower(new.email);
  if not found then
    raise exception 'This vision board is private.';
  end if;
  insert into public.profiles (id, email, display_name, theme)
  values (new.id, new.email, m.display_name, m.theme)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Membership check used by every policy
create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid());
$$;

-- updated_at helper
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------------------------------------------------------------------------
-- Boards: exactly three — 'blue' (my vision), 'green' (Paige), 'shared' (ours)
-- ---------------------------------------------------------------------------
create table if not exists public.boards (
  id          uuid primary key default gen_random_uuid(),
  theme       text not null unique check (theme in ('blue', 'green', 'shared')),
  title       text not null,
  tagline     text,
  cover_path  text,
  grid_size   int  not null default 4 check (grid_size in (3, 4, 5)),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  board_id   uuid not null references public.boards(id) on delete cascade,
  name       text not null,
  position   int  not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (board_id, name)
);

create table if not exists public.objectives (
  id           uuid primary key default gen_random_uuid(),
  board_id     uuid not null references public.boards(id) on delete cascade,
  title        text not null,
  description  text,
  notes        text,
  category_id  uuid references public.categories(id) on delete set null,
  status       text not null default 'dreaming'
               check (status in ('dreaming', 'planned', 'in_progress', 'completed', 'on_hold')),
  priority     text check (priority in ('low', 'medium', 'high')),
  target_date  date,
  sticker      text,
  position     double precision not null default 0,
  created_by   uuid references public.profiles(id) on delete set null,
  updated_by   uuid references public.profiles(id) on delete set null,
  completed_by uuid references public.profiles(id) on delete set null,
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists objectives_board_idx on public.objectives(board_id, position);

create table if not exists public.objective_images (
  id           uuid primary key default gen_random_uuid(),
  objective_id uuid not null references public.objectives(id) on delete cascade,
  path         text not null,
  width        int,
  height       int,
  caption      text,
  note         text,
  position     double precision not null default 0,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists objective_images_obj_idx on public.objective_images(objective_id, position);

-- ---------------------------------------------------------------------------
-- Phase 2 features
-- scope: whose item it is — 'blue', 'green' or 'shared'
-- ---------------------------------------------------------------------------
create table if not exists public.timeline_events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  event_date  date not null,
  kind        text not null default 'milestone' check (kind in ('milestone', 'date', 'achievement')),
  status      text not null default 'expected' check (status in ('expected', 'completed')),
  scope       text not null default 'shared' check (scope in ('blue', 'green', 'shared')),
  notes       text,
  image_paths text[] not null default '{}',
  created_by  uuid references public.profiles(id) on delete set null,
  updated_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.monthly_reflections (
  id           uuid primary key default gen_random_uuid(),
  month        text not null check (month ~ '^\d{4}-\d{2}$'),
  scope        text not null check (scope in ('blue', 'green', 'shared')),
  achieve      text,
  excited      text,
  focus        text,
  accomplished text,
  improve      text,
  updated_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (month, scope)
);

create table if not exists public.memories (
  id          uuid primary key default gen_random_uuid(),
  path        text not null,
  width       int,
  height      int,
  caption     text,
  memory_date date not null default current_date,
  tags        text[] not null default '{}',
  scope       text not null default 'shared' check (scope in ('blue', 'green', 'shared')),
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.bucket_list_items (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  notes      text,
  done       boolean not null default false,
  done_at    timestamptz,
  done_by    uuid references public.profiles(id) on delete set null,
  position   double precision not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dream_jar_items (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text,
  image_path  text,
  category    text,
  picked_at   timestamptz,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.achievements (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique,
  unlocked_by uuid references public.profiles(id) on delete set null,
  unlocked_at timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.quotes (
  id         uuid primary key default gen_random_uuid(),
  text       text not null,
  author     text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.activity_log (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid references public.profiles(id) on delete set null,
  verb        text not null,
  entity_type text not null,
  entity_id   uuid,
  summary     text not null,
  scope       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists activity_log_created_idx on public.activity_log(created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers, RLS policies and realtime for every app table
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','boards','categories','objectives','objective_images','timeline_events',
    'monthly_reflections','memories','bucket_list_items','dream_jar_items',
    'achievements','quotes','activity_log'
  ] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$I', t);
    execute format('create trigger touch_%1$s before update on public.%1$I for each row execute function public.touch_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('create policy "members read" on public.%I for select to authenticated using (public.is_member())', t);
    if t <> 'profiles' then
      execute format('drop policy if exists "members write" on public.%I', t);
      execute format('create policy "members write" on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
    end if;
    -- realtime
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- Profiles: you can edit only your own name
drop policy if exists "edit own profile" on public.profiles;
create policy "edit own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- Private image storage: bucket "vision", readable/writable only by members
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vision', 'vision', false, 15728640, array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif'])
on conflict (id) do nothing;

drop policy if exists "members read images"   on storage.objects;
drop policy if exists "members upload images" on storage.objects;
drop policy if exists "members update images" on storage.objects;
drop policy if exists "members delete images" on storage.objects;
create policy "members read images"   on storage.objects for select to authenticated using (bucket_id = 'vision' and public.is_member());
create policy "members upload images" on storage.objects for insert to authenticated with check (bucket_id = 'vision' and public.is_member());
create policy "members update images" on storage.objects for update to authenticated using (bucket_id = 'vision' and public.is_member());
create policy "members delete images" on storage.objects for delete to authenticated using (bucket_id = 'vision' and public.is_member());
