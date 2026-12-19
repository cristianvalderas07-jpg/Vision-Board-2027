-- ============================================================================
-- 004 — Phase 2: multiple bingo cards, featured goals, sticky notes, home
-- settings, Our First Home, shared experiences, relationship milestones,
-- 2027 Wrapped photo selection.
--
-- ADDITIVE ONLY: creates new tables and adds new columns with defaults.
-- Nothing is dropped, renamed or deleted. Safe to run more than once.
-- Your current bingo card is copied into the new system automatically.
-- ============================================================================

-- ---------------------------------------------------------------- new columns
alter table public.objectives add column if not exists featured boolean not null default false;
alter table public.memories   add column if not exists in_wrapped boolean not null default false;

-- ---------------------------------------------------------------- bingo cards
create table if not exists public.bingo_cards (
  id           uuid primary key default gen_random_uuid(),
  board_id     uuid not null references public.boards(id) on delete cascade,
  title        text not null,
  grid_size    int  not null default 4 check (grid_size in (3, 4, 5)),
  free_center  boolean not null default false,
  center_label text,
  position     double precision not null default 0,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists bingo_cards_board_idx on public.bingo_cards(board_id, position);

-- Which goals sit on which card, and in which square (slot = row * size + col)
create table if not exists public.bingo_card_items (
  id           uuid primary key default gen_random_uuid(),
  card_id      uuid not null references public.bingo_cards(id) on delete cascade,
  objective_id uuid not null references public.objectives(id) on delete cascade,
  slot         int  not null check (slot >= 0 and slot < 25),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (card_id, objective_id)
);
create index if not exists bingo_card_items_card_idx on public.bingo_card_items(card_id);

-- ---------------------------------------------------------------- sticky notes
create table if not exists public.sticky_notes (
  id         uuid primary key default gen_random_uuid(),
  board_id   uuid not null references public.boards(id) on delete cascade,
  text       text not null default '',
  color      text not null default 'yellow' check (color in ('yellow', 'blue', 'green', 'pink')),
  position   double precision not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- shared key/value settings
-- (home photo, home message, dream-home journal, wrapped messages, home budget…)
create table if not exists public.app_settings (
  id         uuid primary key default gen_random_uuid(),
  key        text not null unique,
  value      jsonb,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- Our First Home
create table if not exists public.home_inspiration (
  id         uuid primary key default gen_random_uuid(),
  room       text not null default 'living',
  path       text not null,
  width      int,
  height     int,
  caption    text,
  note       text,
  position   double precision not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.home_items (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  description     text,
  image_path      text,
  category        text not null default 'furniture' check (category in ('furniture', 'appliances', 'decoration', 'kitchen', 'other')),
  estimated_price numeric(12, 2),
  actual_price    numeric(12, 2),
  priority        text check (priority in ('low', 'medium', 'high')),
  status          text not null default 'wishlist' check (status in ('wishlist', 'planning', 'purchased')),
  purchased_at    timestamptz,
  position        double precision not null default 0,
  created_by      uuid references public.profiles(id) on delete set null,
  updated_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------- shared experiences
create table if not exists public.shared_experiences (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text,
  recurring   boolean not null default false,
  done        boolean not null default false,
  done_at     timestamptz,
  done_by     uuid references public.profiles(id) on delete set null,
  position    double precision not null default 0,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.experience_logs (
  id            uuid primary key default gen_random_uuid(),
  experience_id uuid not null references public.shared_experiences(id) on delete cascade,
  month         text not null check (month ~ '^\d{4}-\d{2}$'),
  note          text,
  done_by       uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (experience_id, month)
);

-- ---------------------------------------------------------------- relationship milestones
create table if not exists public.relationship_milestones (
  id             uuid primary key default gen_random_uuid(),
  title          text not null,
  milestone_date date not null,
  message        text,
  notes          text,
  image_paths    text[] not null default '{}',
  memory_ids     uuid[] not null default '{}',
  created_by     uuid references public.profiles(id) on delete set null,
  updated_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------- triggers, RLS, realtime
do $$
declare t text;
begin
  foreach t in array array[
    'bingo_cards','bingo_card_items','sticky_notes','app_settings','home_inspiration',
    'home_items','shared_experiences','experience_logs','relationship_milestones'
  ] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$I', t);
    execute format('create trigger touch_%1$s before update on public.%1$I for each row execute function public.touch_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('create policy "members read" on public.%I for select to authenticated using (public.is_member())', t);
    execute format('drop policy if exists "members write" on public.%I', t);
    execute format('create policy "members write" on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ---------------------------------------------------------------- keep the existing bingo
-- For every board that has no bingo card yet, create one with the same grid size
-- and the same goals in the same squares the old single bingo showed
-- (the first N×N goals in board order).
do $$
declare b record; new_card uuid;
begin
  for b in select * from public.boards loop
    if not exists (select 1 from public.bingo_cards where board_id = b.id) then
      insert into public.bingo_cards (board_id, title, grid_size, position)
      values (b.id, case b.theme when 'shared' then 'Couple Bingo' else '2027 Personal Bingo' end, b.grid_size, 1)
      returning id into new_card;

      insert into public.bingo_card_items (card_id, objective_id, slot)
      select new_card, o.id, (o.rn - 1)::int
      from (
        select id, row_number() over (order by position, created_at) as rn
        from public.objectives where board_id = b.id
      ) o
      where o.rn <= b.grid_size * b.grid_size;
    end if;
  end loop;
end $$;

-- Default homepage message (only if not set yet)
insert into public.app_settings (key, value)
values ('home_message', to_jsonb('A year to grow, explore, achieve our dreams and build a life together.'::text))
on conflict (key) do nothing;
