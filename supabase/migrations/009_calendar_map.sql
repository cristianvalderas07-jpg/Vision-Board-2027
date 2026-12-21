-- ============================================================================
-- 009 — OURS Phase 3: Our Calendar and Our Map.
--
-- ADDITIVE ONLY. Seven new tables, two helper functions and default categories.
-- No existing table, column, row or policy is changed. One transaction; safe to
-- run more than once.
--
-- Privacy (new in OURS): calendar events can be private. Every other new table
-- follows the usual OURS rule (both members read and write everything).
--   shared event                 → both see it, both edit it
--   personal event (blue/green)  → both see it, only its owner edits it
--   personal + is_private        → only its owner sees and edits it
-- ============================================================================
begin;

-- ---------------------------------------------------------------- helpers
-- 'blue' or 'green' for the signed-in member (null for anyone else)
create or replace function public.my_theme()
returns text language sql stable security definer set search_path = public as $$
  select theme from public.profiles where id = auth.uid();
$$;
grant execute on function public.my_theme() to authenticated;

-- ---------------------------------------------------------------- calendar
create table if not exists public.calendar_categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  color      text not null default '#7c8aa5' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon       text,
  position   double precision not null default 0,
  hidden     boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists calendar_categories_name_idx on public.calendar_categories (lower(name));

create table if not exists public.calendar_events (
  id               uuid primary key default gen_random_uuid(),
  title            text not null check (length(trim(title)) > 0),
  description      text,
  notes            text,
  all_day          boolean not null default false,
  -- timed events: real instants
  starts_at        timestamptz,
  ends_at          timestamptz,
  -- all-day events: calendar dates (end inclusive), no time zone games
  start_date       date,
  end_date         date,
  -- the zone the event was planned in; repeats follow this zone's wall clock
  timezone         text not null default 'UTC',
  owner            text not null default 'shared' check (owner in ('shared', 'blue', 'green')),
  is_private       boolean not null default false,
  category_id      uuid references public.calendar_categories(id) on delete set null,
  location_text    text,
  url              text,
  color            text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  -- RFC 5545 rule without DTSTART, e.g. FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270630T000000Z
  rrule            text,
  -- "this and future" edits end a series and start a new one that points back here
  split_from_id    uuid references public.calendar_events(id) on delete set null,
  reminder_minutes int check (reminder_minutes is null or reminder_minutes between 0 and 40320),
  created_by       uuid references public.profiles(id) on delete set null,
  updated_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint calendar_events_private_is_personal check (not (owner = 'shared' and is_private)),
  constraint calendar_events_timing check (
    (all_day and start_date is not null and end_date is not null and end_date >= start_date)
    or (not all_day and starts_at is not null and ends_at is not null and ends_at >= starts_at)
  )
);
create index if not exists calendar_events_starts_idx on public.calendar_events (starts_at);
create index if not exists calendar_events_start_date_idx on public.calendar_events (start_date);
create index if not exists calendar_events_owner_idx on public.calendar_events (owner);
create index if not exists calendar_events_category_idx on public.calendar_events (category_id);

-- One changed or cancelled occurrence of a repeating event.
-- occurrence_key = the occurrence's original local start ('2027-03-05T10:00' or '2027-03-05').
create table if not exists public.calendar_event_exceptions (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references public.calendar_events(id) on delete cascade,
  occurrence_key text not null,
  cancelled      boolean not null default false,
  title          text,
  description    text,
  notes          text,
  location_text  text,
  starts_at      timestamptz,
  ends_at        timestamptz,
  start_date     date,
  end_date       date,
  created_by     uuid references public.profiles(id) on delete set null,
  updated_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (event_id, occurrence_key)
);

-- ---------------------------------------------------------------- map
create table if not exists public.map_place_categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  color      text not null default '#7c8aa5' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon       text,
  position   double precision not null default 0,
  hidden     boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists map_place_categories_name_idx on public.map_place_categories (lower(name));

create table if not exists public.map_places (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (length(trim(name)) > 0),
  lat              double precision not null check (lat between -90 and 90),
  lng              double precision not null check (lng between -180 and 180),
  -- where it was first saved; kept when the marker is moved on purpose
  original_lat     double precision check (original_lat between -90 and 90),
  original_lng     double precision check (original_lng between -180 and 180),
  source           text not null default 'manual' check (source in ('search', 'manual')),
  source_ref       text,          -- e.g. 'osm:node/123' from the search provider
  address          text,
  city             text,
  country          text,
  country_code     text,
  category_id      uuid references public.map_place_categories(id) on delete set null,
  status           text not null default 'want_to_go' check (status in ('want_to_go', 'visited', 'favourite', 'not_interested')),
  description      text,
  notes            text,
  photo_path       text,          -- Storage bucket "vision"
  website          text,
  price_level      int check (price_level between 1 and 4),
  duration_minutes int check (duration_minutes between 0 and 10080),
  rating           int check (rating between 1 and 5),
  created_by       uuid references public.profiles(id) on delete set null,
  updated_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists map_places_status_idx on public.map_places (status);
create index if not exists map_places_category_idx on public.map_places (category_id);

create table if not exists public.map_place_visits (
  id         uuid primary key default gen_random_uuid(),
  place_id   uuid not null references public.map_places(id) on delete cascade,
  visited_on date not null default current_date,
  notes      text,
  rating     int check (rating between 1 and 5),
  -- the calendar event of that visit, if any; deleting the event keeps the visit
  event_id   uuid references public.calendar_events(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists map_place_visits_place_idx on public.map_place_visits (place_id, visited_on);

-- ---------------------------------------------------------------- events ↔ places
-- Deleting a place never deletes an event: the link keeps the place's name and
-- address (label/address) and only loses place_id.
create table if not exists public.calendar_event_places (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.calendar_events(id) on delete cascade,
  place_id   uuid references public.map_places(id) on delete set null,
  position   int not null default 0,
  label      text not null,
  address    text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists calendar_event_places_event_idx on public.calendar_event_places (event_id, position);
create index if not exists calendar_event_places_place_idx on public.calendar_event_places (place_id);
create unique index if not exists calendar_event_places_unique_idx on public.calendar_event_places (event_id, place_id) where place_id is not null;

-- ---------------------------------------------------------------- default categories
insert into public.calendar_categories (name, color, icon, position)
select v.name, v.color, v.icon, v.position from (values
  ('Dates & Romance', '#c0607a', 'heart', 1),
  ('Work', '#5b7fa6', 'briefcase', 2),
  ('University', '#7d6bb3', 'graduation-cap', 3),
  ('Travel', '#3f9c9c', 'plane', 4),
  ('Fitness', '#5e9e5a', 'dumbbell', 5),
  ('Food & Restaurants', '#d08a3c', 'utensils', 6),
  ('Activities & Experiences', '#b9933a', 'sparkles', 7),
  ('Personal', '#8a8f99', 'user', 8),
  ('Important', '#c2412d', 'alert-circle', 9)
) as v(name, color, icon, position)
where not exists (select 1 from public.calendar_categories c where lower(c.name) = lower(v.name));

insert into public.map_place_categories (name, color, icon, position)
select v.name, v.color, v.icon, v.position from (values
  ('Restaurants', '#d0643c', 'utensils', 1),
  ('Cafés & Brunch', '#a3794f', 'coffee', 2),
  ('Bars & Nightlife', '#8a4fb0', 'wine', 3),
  ('Parks & Nature', '#4f9a55', 'trees', 4),
  ('Beaches', '#2f9bb8', 'waves', 5),
  ('Activities', '#c99a2e', 'ticket', 6),
  ('Museums & Culture', '#6a6fc2', 'landmark', 7),
  ('Shopping', '#c25a8c', 'shopping-bag', 8),
  ('Romantic Places', '#d04f6a', 'heart', 9),
  ('Travel & Getaways', '#3f86c2', 'plane', 10),
  ('Other', '#7c8aa5', 'map-pin', 11)
) as v(name, color, icon, position)
where not exists (select 1 from public.map_place_categories c where lower(c.name) = lower(v.name));

-- ---------------------------------------------------------------- triggers, grants, realtime
do $$
declare t text;
begin
  foreach t in array array['calendar_categories','calendar_events','calendar_event_exceptions','calendar_event_places',
                           'map_place_categories','map_places','map_place_visits'] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$I', t);
    execute format('create trigger touch_%1$s before update on public.%1$I for each row execute function public.touch_updated_at()', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('alter table public.%I enable row level security', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ---------------------------------------------------------------- RLS: shared collaboration tables
do $$
declare t text;
begin
  foreach t in array array['calendar_categories','map_place_categories','map_places','map_place_visits'] loop
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('create policy "members read" on public.%I for select to authenticated using (public.is_member())', t);
    execute format('drop policy if exists "members write" on public.%I', t);
    execute format('create policy "members write" on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- RLS: events
drop policy if exists "events read" on public.calendar_events;
create policy "events read" on public.calendar_events for select to authenticated
  using (public.is_member() and (owner = 'shared' or not is_private or owner = public.my_theme()));

drop policy if exists "events insert" on public.calendar_events;
create policy "events insert" on public.calendar_events for insert to authenticated
  with check (public.is_member() and (owner = 'shared' or owner = public.my_theme()));

drop policy if exists "events update" on public.calendar_events;
create policy "events update" on public.calendar_events for update to authenticated
  using (public.is_member() and (owner = 'shared' or owner = public.my_theme()))
  with check (public.is_member() and (owner = 'shared' or owner = public.my_theme()));

drop policy if exists "events delete" on public.calendar_events;
create policy "events delete" on public.calendar_events for delete to authenticated
  using (public.is_member() and (owner = 'shared' or owner = public.my_theme()));

-- exceptions and place links: exactly the permissions of their event
do $$
declare t text;
begin
  foreach t in array array['calendar_event_exceptions', 'calendar_event_places'] loop
    execute format('drop policy if exists "via event read" on public.%I', t);
    execute format($p$create policy "via event read" on public.%I for select to authenticated
      using (exists (select 1 from public.calendar_events e where e.id = event_id
                     and public.is_member() and (e.owner = 'shared' or not e.is_private or e.owner = public.my_theme())))$p$, t);
    execute format('drop policy if exists "via event write" on public.%I', t);
    execute format($p$create policy "via event write" on public.%I for all to authenticated
      using (exists (select 1 from public.calendar_events e where e.id = event_id
                     and public.is_member() and (e.owner = 'shared' or e.owner = public.my_theme())))
      with check (exists (select 1 from public.calendar_events e where e.id = event_id
                     and public.is_member() and (e.owner = 'shared' or e.owner = public.my_theme())))$p$, t);
  end loop;
end $$;

commit;
