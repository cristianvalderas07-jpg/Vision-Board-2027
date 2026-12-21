-- ============================================================================
-- 008 — OURS Phase 2: measurable goals, a richer Monthly Reset, Memory Wall
-- and Dream Jar, and the links between them.
--
-- ADDITIVE ONLY. Nothing is dropped, renamed, truncated or deleted:
--   * new columns are nullable or have defaults, so every existing row stays
--     valid exactly as it is (existing goals become "simple" goals, existing
--     dreams become "saved" + "shared");
--   * the only relaxed rule is memories.path, which may now be empty so a
--     memory can be text only. Every existing memory keeps its photo.
--   * two new tables use the same member-only Row Level Security as every
--     other table, so both of you can read them and backups include them.
-- Runs in one transaction and is safe to run more than once.
-- ============================================================================
begin;

-- ---------------------------------------------------------------- goals
alter table public.objectives add column if not exists progress_type text not null default 'simple';
do $$ begin
  alter table public.objectives add constraint objectives_progress_type_check
    check (progress_type in ('simple', 'numeric', 'milestones'));
exception when duplicate_object then null; end $$;
alter table public.objectives add column if not exists target_value  numeric;
alter table public.objectives add column if not exists current_value numeric;
alter table public.objectives add column if not exists unit          text;
-- the dream this goal grew from (the dream itself is kept, never copied)
alter table public.objectives add column if not exists dream_id uuid references public.dream_jar_items(id) on delete set null;
create index if not exists objectives_dream_idx on public.objectives(dream_id);

-- Steps of a "milestones" goal
create table if not exists public.goal_milestones (
  id           uuid primary key default gen_random_uuid(),
  objective_id uuid not null references public.objectives(id) on delete cascade,
  title        text not null,
  done         boolean not null default false,
  done_at      timestamptz,
  done_by      uuid references public.profiles(id) on delete set null,
  position     double precision not null default 0,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists goal_milestones_obj_idx on public.goal_milestones(objective_id, position);

-- History of numeric progress ("+3 books on 12 March"), so monthly and yearly
-- summaries can show real progress instead of guessing.
create table if not exists public.goal_progress_entries (
  id           uuid primary key default gen_random_uuid(),
  objective_id uuid not null references public.objectives(id) on delete cascade,
  delta        numeric not null,
  value_after  numeric not null,
  note         text,
  logged_at    timestamptz not null default now(),
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists goal_progress_entries_obj_idx on public.goal_progress_entries(objective_id, logged_at);

-- ---------------------------------------------------------------- monthly reset
-- One row per month (and per person / shared) holds that month's plan and,
-- once it is over, its review. Existing answers stay in their columns.
alter table public.monthly_reflections add column if not exists proud            text;
alter table public.monthly_reflections add column if not exists struggled        text;
alter table public.monthly_reflections add column if not exists learned          text;
alter table public.monthly_reflections add column if not exists favourite_memory text;
alter table public.monthly_reflections add column if not exists habits           text;
alter table public.monthly_reflections add column if not exists important_dates  text;
alter table public.monthly_reflections add column if not exists focus_goal_ids   uuid[] not null default '{}';
-- when set, the month is "closed": shown read-only until you choose to edit it
alter table public.monthly_reflections add column if not exists closed_at        timestamptz;

-- ---------------------------------------------------------------- memories
alter table public.memories alter column path drop not null;   -- text-only memories
alter table public.memories add column if not exists title        text;
alter table public.memories add column if not exists favorite     boolean not null default false;
alter table public.memories add column if not exists objective_id uuid references public.objectives(id) on delete set null;
alter table public.memories add column if not exists dream_id     uuid references public.dream_jar_items(id) on delete set null;

-- ---------------------------------------------------------------- dream jar
alter table public.dream_jar_items add column if not exists status text not null default 'saved';
do $$ begin
  alter table public.dream_jar_items add constraint dream_jar_items_status_check
    check (status in ('saved', 'planned', 'completed'));
exception when duplicate_object then null; end $$;
alter table public.dream_jar_items add column if not exists scope text not null default 'shared';
do $$ begin
  alter table public.dream_jar_items add constraint dream_jar_items_scope_check
    check (scope in ('blue', 'green', 'shared'));
exception when duplicate_object then null; end $$;
alter table public.dream_jar_items add column if not exists target_date  date;
alter table public.dream_jar_items add column if not exists completed_at timestamptz;
alter table public.dream_jar_items add column if not exists completed_by uuid references public.profiles(id) on delete set null;

-- ---------------------------------------------------------------- triggers, access, RLS, realtime
-- Same rules as every other table: only the two members can read or write.
do $$
declare t text;
begin
  foreach t in array array['goal_milestones', 'goal_progress_entries'] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$I', t);
    execute format('create trigger touch_%1$s before update on public.%1$I for each row execute function public.touch_updated_at()', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('revoke all on public.%I from anon', t);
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

commit;
