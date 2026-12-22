-- ============================================================================
-- 010 — OURS Phase 4: Our Kitchen (recipes, meal planner, shopping list, pantry).
--
-- ADDITIVE ONLY. Nine new tables and their default categories. No existing table,
-- column, row or policy is changed, renamed or removed. One transaction; safe to
-- run more than once (every statement is "if not exists" / "drop … if exists" on
-- objects this file itself creates).
--
-- Everything in Our Kitchen is shared: both members read and write every row,
-- nobody else sees anything (the same "members read / members write" rule as the
-- other shared tables). There are no private kitchen rows, so a backup made by
-- either person contains all of it.
--
-- Links to earlier phases (never cascade into them):
--   planned_meals.place_id          → map_places       (on delete set null)
--   planned_meals.calendar_event_id → calendar_events  (on delete set null)
-- ============================================================================
begin;

-- ---------------------------------------------------------------- categories
-- one table for both lists: kind = 'recipe' (Breakfast, Dinner…) or 'shop' (supermarket aisles)
create table if not exists public.kitchen_categories (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('recipe', 'shop')),
  name       text not null check (length(trim(name)) > 0),
  color      text not null default '#7c8aa5' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon       text,
  position   double precision not null default 0,
  hidden     boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists kitchen_categories_name_idx on public.kitchen_categories (kind, lower(name));

-- ---------------------------------------------------------------- ingredient catalogue
-- The identity of an ingredient. Recipe lines, shopping items and pantry items point here,
-- so quantities are only ever added up for the SAME ingredient — never because names look alike.
create table if not exists public.ingredients (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (length(trim(name)) > 0),
  -- normalised name (lower case, no accents, singular): the matching key
  name_key         text not null,
  -- other spellings people typed for it, normalised the same way
  aliases          text[] not null default '{}',
  default_unit     text,
  shop_category_id uuid references public.kitchen_categories(id) on delete set null,
  -- optional conversions entered by the members (never guessed by the app)
  grams_per_unit   numeric check (grams_per_unit is null or grams_per_unit > 0),  -- e.g. 1 egg ≈ 60 g
  grams_per_ml     numeric check (grams_per_ml is null or grams_per_ml > 0),      -- density, e.g. flour ≈ 0.5
  -- optional price: `price` for `price_quantity` `price_unit` (e.g. 2.10 for 1 kg)
  price            numeric check (price is null or price >= 0),
  price_quantity   numeric check (price_quantity is null or price_quantity > 0),
  price_unit       text,
  price_updated_at timestamptz,
  -- optional nutrition per 100 g, from a package label: {kcal, protein, carbs, fat, fibre}
  nutrition        jsonb,
  -- "running low" threshold for the pantry
  low_stock        numeric check (low_stock is null or low_stock >= 0),
  low_stock_unit   text,
  notes            text,
  archived         boolean not null default false,
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index if not exists ingredients_name_key_idx on public.ingredients (name_key);

-- ---------------------------------------------------------------- recipes
create table if not exists public.recipes (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (length(trim(title)) > 0),
  description   text,
  cover_path    text,                              -- Storage bucket "vision", folder recipes/
  photo_paths   text[] not null default '{}',
  category_ids  uuid[] not null default '{}',      -- kitchen_categories (kind 'recipe'); not enforced by a FK
  tags          text[] not null default '{}',
  cuisine       text,
  prep_minutes  integer check (prep_minutes is null or prep_minutes >= 0),
  cook_minutes  integer check (cook_minutes is null or cook_minutes >= 0),
  total_minutes integer check (total_minutes is null or total_minutes >= 0),  -- null = prep + cook
  difficulty    text check (difficulty is null or difficulty in ('easy', 'medium', 'hard')),
  servings      numeric not null default 2 check (servings > 0),
  -- ordered steps: [{"text": "...", "timer_minutes": 10}]
  steps         jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array'),
  tips          text,
  -- optional manual nutrition PER SERVING: {kcal, protein, carbs, fat, fibre}
  nutrition     jsonb,
  source_url    text,
  -- 'blue' and/or 'green': each person keeps their own favourites
  favourite_by  text[] not null default '{}',
  archived_at   timestamptz,
  -- goes up on every edit; planned meals remember the version they copied
  version       integer not null default 1,
  created_by    uuid references public.profiles(id) on delete set null,
  updated_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.recipe_ingredients (
  id            uuid primary key default gen_random_uuid(),
  recipe_id     uuid not null references public.recipes(id) on delete cascade,
  position      double precision not null default 0,
  section       text,                              -- e.g. "For the sauce"
  ingredient_id uuid references public.ingredients(id) on delete set null,
  name          text not null check (length(trim(name)) > 0),  -- as shown in the recipe
  raw_text      text,                              -- the line as it was typed
  quantity      numeric check (quantity is null or quantity >= 0),
  quantity_max  numeric check (quantity_max is null or quantity_max >= 0),     -- ranges: 2–3
  unit          text,
  note          text,                              -- "finely chopped"
  optional      boolean not null default false,
  to_taste      boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists recipe_ingredients_recipe_idx on public.recipe_ingredients (recipe_id, position);
create index if not exists recipe_ingredients_ingredient_idx on public.recipe_ingredients (ingredient_id);

-- ---------------------------------------------------------------- meal planner
create table if not exists public.planned_meals (
  id                uuid primary key default gen_random_uuid(),
  meal_date         date not null,
  slot              text not null check (slot in ('breakfast', 'lunch', 'dinner', 'snack')),
  position          double precision not null default 0,
  kind              text not null default 'recipe' check (kind in ('recipe', 'custom', 'eat_out', 'undecided')),
  recipe_id         uuid references public.recipes(id) on delete set null,
  title             text,
  servings          numeric not null default 2 check (servings > 0),
  status            text not null default 'planned' check (status in ('planned', 'prepared', 'skipped', 'changed')),
  notes             text,
  -- frozen copy of the recipe (title, servings, version, ingredient lines). Past or finished
  -- meals keep it, so editing or deleting a recipe never rewrites history.
  snapshot          jsonb,
  place_id          uuid references public.map_places(id) on delete set null,
  calendar_event_id uuid references public.calendar_events(id) on delete set null,
  -- set when this meal's ingredients were taken out of the pantry (only ever once)
  deducted_at       timestamptz,
  deducted_by       uuid references public.profiles(id) on delete set null,
  created_by        uuid references public.profiles(id) on delete set null,
  updated_by        uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists planned_meals_date_idx on public.planned_meals (meal_date, slot, position);
create index if not exists planned_meals_recipe_idx on public.planned_meals (recipe_id);
create unique index if not exists planned_meals_event_idx on public.planned_meals (calendar_event_id) where calendar_event_id is not null;

-- ---------------------------------------------------------------- shopping
create table if not exists public.shopping_lists (
  id           uuid primary key default gen_random_uuid(),
  name         text not null default 'Shopping list' check (length(trim(name)) > 0),
  period_start date,
  period_end   date,
  status       text not null default 'active' check (status in ('active', 'completed')),
  completed_at timestamptz,
  total_cost   numeric check (total_cost is null or total_cost >= 0),
  notes        text,
  created_by   uuid references public.profiles(id) on delete set null,
  updated_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (period_end is null or period_start is null or period_end >= period_start)
);

create table if not exists public.pantry_items (
  id            uuid primary key default gen_random_uuid(),
  ingredient_id uuid references public.ingredients(id) on delete set null,
  name          text not null check (length(trim(name)) > 0),
  quantity      numeric not null default 0 check (quantity >= 0),   -- never negative
  unit          text,
  category_id   uuid references public.kitchen_categories(id) on delete set null,
  location      text not null default 'cupboard' check (location in ('fridge', 'freezer', 'cupboard', 'other')),
  expires_on    date,
  finished_at   timestamptz,
  notes         text,
  created_by    uuid references public.profiles(id) on delete set null,
  updated_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists pantry_items_ingredient_idx on public.pantry_items (ingredient_id);
create index if not exists pantry_items_expiry_idx on public.pantry_items (expires_on) where finished_at is null;

create table if not exists public.shopping_items (
  id             uuid primary key default gen_random_uuid(),
  list_id        uuid not null references public.shopping_lists(id) on delete cascade,
  ingredient_id  uuid references public.ingredients(id) on delete set null,
  name           text not null check (length(trim(name)) > 0),
  quantity       numeric check (quantity is null or quantity >= 0),
  unit           text,
  category_id    uuid references public.kitchen_categories(id) on delete set null,
  source         text not null default 'manual' check (source in ('manual', 'recipes')),
  -- for generated items: which group of the plan it came from, and how it was worked out
  gen_key        text,
  calc           jsonb,
  manual_edit    boolean not null default false,
  purchased      boolean not null default false,
  purchased_at   timestamptz,
  purchased_by   uuid references public.profiles(id) on delete set null,
  price          numeric check (price is null or price >= 0),
  note           text,
  pantry_item_id uuid references public.pantry_items(id) on delete set null,
  position       double precision not null default 0,
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists shopping_items_list_idx on public.shopping_items (list_id, position);
create index if not exists shopping_items_ingredient_idx on public.shopping_items (ingredient_id);

-- every change to the pantry, so it can be explained and undone
create table if not exists public.pantry_movements (
  id               uuid primary key default gen_random_uuid(),
  pantry_item_id   uuid references public.pantry_items(id) on delete set null,
  ingredient_id    uuid references public.ingredients(id) on delete set null,
  name             text not null,
  change           numeric not null,                -- + added, − used
  unit             text,
  reason           text not null check (reason in ('purchase', 'meal', 'manual', 'finished')),
  meal_id          uuid references public.planned_meals(id) on delete set null,
  shopping_item_id uuid references public.shopping_items(id) on delete set null,
  created_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists pantry_movements_item_idx on public.pantry_movements (pantry_item_id, created_at);
create index if not exists pantry_movements_meal_idx on public.pantry_movements (meal_id);

-- ---------------------------------------------------------------- default categories (only if absent)
insert into public.kitchen_categories (kind, name, color, icon, position)
select 'recipe', v.name, v.color, v.icon, v.position from (values
  ('Breakfast', '#d9a441', 'sunrise', 1),
  ('Lunch', '#7aa65a', 'sandwich', 2),
  ('Dinner', '#c0603c', 'utensils', 3),
  ('Snacks', '#b9873a', 'cookie', 4),
  ('Desserts', '#c2607e', 'cake-slice', 5),
  ('Drinks', '#4f8fb5', 'cup-soda', 6),
  ('Meal Prep', '#6b7fa8', 'boxes', 7),
  ('Quick Meals', '#d08a3c', 'timer', 8),
  ('Healthy Meals', '#4f9a6a', 'leaf', 9),
  ('Special Occasions', '#8a5fb0', 'party-popper', 10)
) as v(name, color, icon, position)
where not exists (select 1 from public.kitchen_categories c where c.kind = 'recipe' and lower(c.name) = lower(v.name));

insert into public.kitchen_categories (kind, name, color, icon, position)
select 'shop', v.name, v.color, v.icon, v.position from (values
  ('Fruit & Vegetables', '#5e9e5a', 'carrot', 1),
  ('Meat & Fish', '#c0603c', 'fish', 2),
  ('Dairy & Eggs', '#d9b441', 'egg', 3),
  ('Bakery', '#b9873a', 'croissant', 4),
  ('Pasta, Rice & Grains', '#c99a2e', 'wheat', 5),
  ('Frozen', '#4f8fb5', 'snowflake', 6),
  ('Drinks', '#3f9c9c', 'cup-soda', 7),
  ('Snacks', '#c2607e', 'cookie', 8),
  ('Cleaning & Household', '#7d6bb3', 'spray-can', 9),
  ('Other', '#7c8aa5', 'shopping-basket', 10)
) as v(name, color, icon, position)
where not exists (select 1 from public.kitchen_categories c where c.kind = 'shop' and lower(c.name) = lower(v.name));

-- ---------------------------------------------------------------- triggers, grants, realtime, RLS
do $$
declare t text;
begin
  foreach t in array array['kitchen_categories','ingredients','recipes','recipe_ingredients','planned_meals',
                           'shopping_lists','pantry_items','shopping_items','pantry_movements'] loop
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
