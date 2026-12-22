-- ============================================================================
-- 011 — OURS Phase 5: Our Finances.
--
-- ADDITIVE ONLY. Thirteen new tables, one new private Storage bucket ("finance")
-- and their policies. No existing table, column, row or policy is changed,
-- renamed or removed (the policies of the "vision" bucket are untouched).
-- One transaction; safe to run more than once.
--
-- PRIVACY (enforced here, not in the app):
--   visibility = 'personal' → only owner_id (= auth.uid()) can read or change it
--   visibility = 'shared'   → both members can read and change it
--   nobody else (and no anonymous visitor) can see anything.
-- Triggers also make sure:
--   • owner_id is always the person who created the row and can't be changed;
--   • a record can't point at another person's personal record (no indirect leaks);
--   • every movement on an account is in that account's space (so a shared account's
--     balance can always be worked out by both of you);
--   • transfers always have exactly two legs, refunds never exceed the expense,
--     a recurring payment can be recorded only once per date, split shares add up.
-- ============================================================================
begin;

-- ---------------------------------------------------------------- helpers
-- may the current user see a row with this visibility / owner?
create or replace function public.fin_visible(p_visibility text, p_owner uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_member() and (p_visibility = 'shared' or p_owner = auth.uid());
$$;
grant execute on function public.fin_visible(text, uuid) to authenticated;

-- may a row (p_vis, p_owner) point at row p_id of p_table?
-- same space only: shared → shared; personal → shared or the same owner's personal
create or replace function public.fin_ref_ok(p_table text, p_id uuid, p_vis text, p_owner uuid, p_strict boolean default false)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v text; o uuid;
begin
  if p_id is null then return true; end if;
  execute format('select visibility, owner_id from public.%I where id = $1', p_table) into v, o using p_id;
  if v is null then return true; end if;            -- missing rows are the foreign key's job
  if p_strict then                                  -- exactly the same space
    return v = p_vis and (v = 'shared' or o = p_owner);
  end if;
  return v = 'shared' or (p_vis = 'personal' and o = p_owner);
end $$;

-- owner and audit stamps: the creator owns the row; nobody can hand it to someone else
create or replace function public.fin_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.owner_id := auth.uid();
      new.created_by := auth.uid();
    end if;
  else
    if auth.uid() is not null then
      new.owner_id := old.owner_id;
      new.created_by := old.created_by;
      new.updated_by := auth.uid();
    end if;
    new.updated_at := now();
  end if;
  if new.visibility = 'personal' and new.owner_id is null then
    raise exception 'A personal record needs an owner';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- accounts
create table if not exists public.fin_accounts (
  id              uuid primary key default gen_random_uuid(),
  visibility      text not null default 'personal' check (visibility in ('personal', 'shared')),
  owner_id        uuid references public.profiles(id),
  name            text not null check (length(trim(name)) > 0),
  kind            text not null default 'current' check (kind in ('cash', 'current', 'savings', 'shared', 'credit_card', 'other')),
  currency        text not null check (currency ~ '^[A-Z]{3}$'),
  initial_balance numeric(14, 2) not null default 0,
  opening_date    date,
  institution     text,
  notes           text,
  color           text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  position        double precision not null default 0,
  archived        boolean not null default false,
  created_by      uuid references public.profiles(id) on delete set null,
  updated_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (visibility = 'shared' or owner_id is not null)
);

-- ---------------------------------------------------------------- categories
create table if not exists public.fin_categories (
  id          uuid primary key default gen_random_uuid(),
  visibility  text not null default 'shared' check (visibility in ('personal', 'shared')),
  owner_id    uuid references public.profiles(id),
  kind        text not null check (kind in ('income', 'expense')),
  name        text not null check (length(trim(name)) > 0),
  parent_id   uuid references public.fin_categories(id) on delete restrict,
  color       text not null default '#7c8aa5' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon        text,
  position    double precision not null default 0,
  archived    boolean not null default false,
  created_by  uuid references public.profiles(id) on delete set null,
  updated_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (visibility = 'shared' or owner_id is not null),
  check (parent_id is null or parent_id <> id)
);
create unique index if not exists fin_categories_shared_name_idx on public.fin_categories (kind, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name)) where visibility = 'shared';

-- ---------------------------------------------------------------- budgets, goals, recurring, imports (referenced by transactions)
create table if not exists public.fin_budgets (
  id           uuid primary key default gen_random_uuid(),
  visibility   text not null default 'personal' check (visibility in ('personal', 'shared')),
  owner_id     uuid references public.profiles(id),
  name         text not null check (length(trim(name)) > 0),
  amount       numeric(14, 2) not null check (amount > 0),
  currency     text not null check (currency ~ '^[A-Z]{3}$'),
  period       text not null default 'month' check (period in ('week', 'month', 'year', 'custom')),
  start_date   date not null,
  end_date     date,
  category_ids uuid[] not null default '{}',     -- empty = every expense category
  thresholds   integer[] not null default '{50,75,90,100}',
  description  text,
  archived     boolean not null default false,
  created_by   uuid references public.profiles(id) on delete set null,
  updated_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (visibility = 'shared' or owner_id is not null),
  check (end_date is null or end_date >= start_date),
  check (period <> 'custom' or end_date is not null)
);

-- the amount a budget had from a given date on (earlier periods keep their own amount)
create table if not exists public.fin_budget_amounts (
  id             uuid primary key default gen_random_uuid(),
  budget_id      uuid not null references public.fin_budgets(id) on delete cascade,
  effective_from date not null,
  amount         numeric(14, 2) not null check (amount > 0),
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (budget_id, effective_from)
);

create table if not exists public.fin_goals (
  id            uuid primary key default gen_random_uuid(),
  visibility    text not null default 'personal' check (visibility in ('personal', 'shared')),
  owner_id      uuid references public.profiles(id),
  name          text not null check (length(trim(name)) > 0),
  description   text,
  target_amount numeric(14, 2) not null check (target_amount > 0),
  currency      text not null check (currency ~ '^[A-Z]{3}$'),
  target_date   date,
  category      text,
  cover_path    text,                                  -- Storage bucket "finance"
  priority      integer not null default 2 check (priority between 1 and 3),   -- 1 high · 2 medium · 3 low
  status        text not null default 'active' check (status in ('active', 'completed', 'paused', 'cancelled')),
  account_id    uuid references public.fin_accounts(id) on delete set null,
  objective_id  uuid references public.objectives(id) on delete set null,   -- optional Vision Board link
  created_by    uuid references public.profiles(id) on delete set null,
  updated_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (visibility = 'shared' or owner_id is not null)
);

create table if not exists public.fin_recurring (
  id                uuid primary key default gen_random_uuid(),
  visibility        text not null default 'personal' check (visibility in ('personal', 'shared')),
  owner_id          uuid references public.profiles(id),
  name              text not null check (length(trim(name)) > 0),
  kind              text not null default 'expense' check (kind in ('income', 'expense')),
  amount            numeric(14, 2) not null check (amount > 0),
  currency          text not null check (currency ~ '^[A-Z]{3}$'),
  category_id       uuid references public.fin_categories(id) on delete restrict,
  account_id        uuid references public.fin_accounts(id) on delete restrict,
  frequency         text not null default 'monthly' check (frequency in ('weekly', 'fortnightly', 'monthly', 'bimonthly', 'quarterly', 'yearly', 'custom')),
  custom_every      integer check (custom_every is null or custom_every between 1 and 366),
  custom_unit       text check (custom_unit is null or custom_unit in ('day', 'week', 'month', 'year')),
  start_date        date not null,
  end_date          date,
  status            text not null default 'active' check (status in ('active', 'paused', 'cancelled')),
  is_subscription   boolean not null default false,
  notes             text,
  calendar_event_id uuid references public.calendar_events(id) on delete set null,
  created_by        uuid references public.profiles(id) on delete set null,
  updated_by        uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (visibility = 'shared' or owner_id is not null),
  check (end_date is null or end_date >= start_date),
  check (frequency <> 'custom' or (custom_every is not null and custom_unit is not null))
);

create table if not exists public.fin_imports (
  id             uuid primary key default gen_random_uuid(),
  visibility     text not null default 'personal' check (visibility in ('personal', 'shared')),
  owner_id       uuid references public.profiles(id),
  account_id     uuid references public.fin_accounts(id) on delete set null,
  file_name      text,                                -- the name only; the file itself is never stored
  row_count      integer not null default 0,
  imported_count integer not null default 0,
  rejected_count integer not null default 0,
  mapping        jsonb,
  created_by     uuid references public.profiles(id) on delete set null,
  updated_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (visibility = 'shared' or owner_id is not null)
);

-- ---------------------------------------------------------------- transactions
create table if not exists public.fin_transactions (
  id                 uuid primary key default gen_random_uuid(),
  visibility         text not null default 'personal' check (visibility in ('personal', 'shared')),
  owner_id           uuid references public.profiles(id),
  kind               text not null check (kind in ('income', 'expense', 'transfer', 'refund', 'adjustment', 'settlement')),
  direction          text not null check (direction in ('in', 'out')),
  title              text not null check (length(trim(title)) > 0),
  amount             numeric(14, 2) not null check (amount > 0),
  currency           text not null check (currency ~ '^[A-Z]{3}$'),     -- always the account's currency
  date               date not null,
  account_id         uuid not null references public.fin_accounts(id) on delete restrict,
  category_id        uuid references public.fin_categories(id) on delete restrict,
  notes              text,
  receipt_path       text,                                               -- Storage bucket "finance"
  -- money spent in another currency (e.g. abroad): what was charged there, and the rate
  original_amount    numeric(14, 2) check (original_amount is null or original_amount > 0),
  original_currency  text check (original_currency is null or original_currency ~ '^[A-Z]{3}$'),
  -- conversion to the space's base currency, frozen when it was made
  fx_rate            numeric(18, 8) check (fx_rate is null or fx_rate > 0),
  fx_base            text check (fx_base is null or fx_base ~ '^[A-Z]{3}$'),
  fx_date            date,
  fx_source          text check (fx_source is null or fx_source in ('frankfurter', 'manual')),
  transfer_id        uuid,                         -- the two legs of a transfer share it
  counterparty_label text,                         -- "from Cristian" on the other side of a transfer
  refund_of          uuid references public.fin_transactions(id) on delete restrict,
  budget_id          uuid references public.fin_budgets(id) on delete set null,
  goal_id            uuid references public.fin_goals(id) on delete set null,
  recurring_id       uuid references public.fin_recurring(id) on delete set null,
  occurrence_date    date,                         -- which due date of the recurring item this pays
  shopping_list_id   uuid references public.shopping_lists(id) on delete set null,
  place_id           uuid references public.map_places(id) on delete set null,
  event_id           uuid references public.calendar_events(id) on delete set null,
  import_id          uuid references public.fin_imports(id) on delete set null,
  created_by         uuid references public.profiles(id) on delete set null,
  updated_by         uuid references public.profiles(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (visibility = 'shared' or owner_id is not null),
  check ((kind in ('income', 'refund') and direction = 'in') or (kind = 'expense' and direction = 'out') or kind in ('transfer', 'adjustment', 'settlement')),
  check (kind <> 'transfer' or transfer_id is not null),
  check (kind <> 'refund' or refund_of is not null),
  check ((original_amount is null) = (original_currency is null)),
  check (recurring_id is null or occurrence_date is not null)
);
create index if not exists fin_transactions_date_idx on public.fin_transactions (date desc);
create index if not exists fin_transactions_account_idx on public.fin_transactions (account_id, date);
create index if not exists fin_transactions_category_idx on public.fin_transactions (category_id);
create index if not exists fin_transactions_transfer_idx on public.fin_transactions (transfer_id) where transfer_id is not null;
create index if not exists fin_transactions_refund_idx on public.fin_transactions (refund_of) where refund_of is not null;
-- a recurring item can be paid only once per due date (safe to retry)
create unique index if not exists fin_transactions_recurring_once_idx on public.fin_transactions (recurring_id, occurrence_date) where recurring_id is not null;

-- ---------------------------------------------------------------- savings entries
create table if not exists public.fin_goal_entries (
  id             uuid primary key default gen_random_uuid(),
  goal_id        uuid not null references public.fin_goals(id) on delete restrict,   -- goals with history are cancelled, not deleted
  kind           text not null check (kind in ('contribution', 'withdrawal')),
  amount         numeric(14, 2) not null check (amount > 0),
  date           date not null,
  notes          text,
  transaction_id uuid references public.fin_transactions(id) on delete set null,
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists fin_goal_entries_goal_idx on public.fin_goal_entries (goal_id, date);

-- ---------------------------------------------------------------- shared money: splits and settlements (always shared)
create table if not exists public.fin_splits (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (length(trim(title)) > 0),
  date           date not null,
  total          numeric(14, 2) not null check (total > 0),
  currency       text not null check (currency ~ '^[A-Z]{3}$'),
  category_id    uuid references public.fin_categories(id) on delete restrict,
  paid_by        uuid not null references public.profiles(id),
  other_user     uuid not null references public.profiles(id),
  payer_share    numeric(14, 2) not null check (payer_share >= 0),
  other_share    numeric(14, 2) not null check (other_share >= 0),
  method         text not null default 'equal' check (method in ('equal', 'percent', 'amount')),
  payer_percent  numeric(5, 2) check (payer_percent is null or payer_percent between 0 and 100),
  -- the payer's own transaction (it can be personal: the other person sees the split, never the account)
  transaction_id uuid references public.fin_transactions(id) on delete set null,
  notes          text,
  created_by     uuid references public.profiles(id) on delete set null,
  updated_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (paid_by <> other_user),
  check (payer_share + other_share = total)
);
create unique index if not exists fin_splits_tx_idx on public.fin_splits (transaction_id) where transaction_id is not null;

create table if not exists public.fin_settlements (
  id          uuid primary key default gen_random_uuid(),
  from_user   uuid not null references public.profiles(id),
  to_user     uuid not null references public.profiles(id),
  amount      numeric(14, 2) not null check (amount > 0),
  currency    text not null check (currency ~ '^[A-Z]{3}$'),
  date        date not null,
  notes       text,
  from_tx     uuid references public.fin_transactions(id) on delete set null,   -- payer's own "settlement" movement (optional)
  to_tx       uuid references public.fin_transactions(id) on delete set null,   -- receiver's own "settlement" movement (optional)
  created_by  uuid references public.profiles(id) on delete set null,
  updated_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (from_user <> to_user)
);

-- ---------------------------------------------------------------- what-if scenarios (hypothetical only)
create table if not exists public.fin_scenarios (
  id          uuid primary key default gen_random_uuid(),
  visibility  text not null default 'personal' check (visibility in ('personal', 'shared')),
  owner_id    uuid references public.profiles(id),
  name        text not null check (length(trim(name)) > 0),
  params      jsonb not null default '{}'::jsonb check (jsonb_typeof(params) = 'object'),
  notes       text,
  created_by  uuid references public.profiles(id) on delete set null,
  updated_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (visibility = 'shared' or owner_id is not null)
);

-- ---------------------------------------------------------------- exchange rates (not private; never rewritten)
create table if not exists public.fin_fx_rates (
  id          uuid primary key default gen_random_uuid(),
  date        date not null,
  base        text not null check (base ~ '^[A-Z]{3}$'),
  quote       text not null check (quote ~ '^[A-Z]{3}$'),
  rate        numeric(18, 8) not null check (rate > 0),
  source      text not null check (source in ('frankfurter', 'manual')),
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (date, base, quote, source),
  check (base <> quote)
);

-- ---------------------------------------------------------------- integrity triggers
create or replace function public.fin_check_refs()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  acc record; orig record; done numeric;
begin
  if tg_table_name = 'fin_transactions' then
    select visibility, owner_id, currency into acc from public.fin_accounts where id = new.account_id;
    if acc is null then raise exception 'Unknown account'; end if;
    -- a movement lives in its account's space, so everyone who sees the account sees all its movements
    if acc.visibility <> new.visibility or (acc.visibility = 'personal' and acc.owner_id is distinct from new.owner_id) then
      raise exception 'This account belongs to another space';
    end if;
    if acc.currency <> new.currency then raise exception 'A movement must be in its account''s currency (%)', acc.currency; end if;
    if not public.fin_ref_ok('fin_categories', new.category_id, new.visibility, new.owner_id) then raise exception 'Category not available here'; end if;
    if not public.fin_ref_ok('fin_budgets', new.budget_id, new.visibility, new.owner_id) then raise exception 'Budget not available here'; end if;
    if not public.fin_ref_ok('fin_goals', new.goal_id, new.visibility, new.owner_id) then raise exception 'Goal not available here'; end if;
    if not public.fin_ref_ok('fin_recurring', new.recurring_id, new.visibility, new.owner_id, true) then raise exception 'Recurring item not available here'; end if;
    if not public.fin_ref_ok('fin_imports', new.import_id, new.visibility, new.owner_id, true) then raise exception 'Import not available here'; end if;
    if new.kind = 'refund' then
      select kind, amount, currency, visibility, owner_id into orig from public.fin_transactions where id = new.refund_of;
      if orig is null or orig.kind <> 'expense' then raise exception 'A refund must point to an expense'; end if;
      if orig.visibility <> new.visibility or (orig.visibility = 'personal' and orig.owner_id is distinct from new.owner_id) then raise exception 'Refund in another space'; end if;
      if orig.currency <> new.currency then raise exception 'A refund must be in the expense''s currency'; end if;
      select coalesce(sum(amount), 0) into done from public.fin_transactions where refund_of = new.refund_of and id <> new.id;
      if done + new.amount > orig.amount then raise exception 'Refunds can''t be more than the expense (% left)', orig.amount - done; end if;
    elsif new.refund_of is not null then
      raise exception 'Only refunds point to an expense';
    end if;
  elsif tg_table_name = 'fin_recurring' then
    if not public.fin_ref_ok('fin_accounts', new.account_id, new.visibility, new.owner_id, true) then raise exception 'This account belongs to another space'; end if;
    if not public.fin_ref_ok('fin_categories', new.category_id, new.visibility, new.owner_id) then raise exception 'Category not available here'; end if;
  elsif tg_table_name = 'fin_goals' then
    if not public.fin_ref_ok('fin_accounts', new.account_id, new.visibility, new.owner_id, true) then raise exception 'This account belongs to another space'; end if;
  elsif tg_table_name = 'fin_imports' then
    if not public.fin_ref_ok('fin_accounts', new.account_id, new.visibility, new.owner_id, true) then raise exception 'This account belongs to another space'; end if;
  elsif tg_table_name = 'fin_categories' then
    if not public.fin_ref_ok('fin_categories', new.parent_id, new.visibility, new.owner_id) then raise exception 'Parent category not available here'; end if;
  end if;
  return new;
end $$;

-- transfers: exactly two legs (one out, one in, different accounts) — checked at the end of each statement batch
create or replace function public.fin_check_transfer()
returns trigger language plpgsql security definer set search_path = public as $$
declare t uuid; n int; outs int; accs int;
begin
  for t in select distinct x from unnest(array[case when tg_op <> 'INSERT' then old.transfer_id end, case when tg_op <> 'DELETE' then new.transfer_id end]) x where x is not null loop
    select count(*), count(*) filter (where direction = 'out'), count(distinct account_id) into n, outs, accs
      from public.fin_transactions where transfer_id = t;
    if n = 0 then continue; end if;
    if n <> 2 or outs <> 1 or accs <> 2 then raise exception 'A transfer needs exactly two movements: one out of an account and one into another'; end if;
    if exists (select 1 from public.fin_transactions where transfer_id = t and kind <> 'transfer') then raise exception 'Transfer legs must be transfers'; end if;
  end loop;
  return null;
end $$;

create or replace function public.fin_check_entry()
returns trigger language plpgsql security definer set search_path = public as $$
declare g record;
begin
  select visibility, owner_id into g from public.fin_goals where id = new.goal_id;
  if not public.fin_ref_ok('fin_transactions', new.transaction_id, g.visibility, g.owner_id, true) then raise exception 'That movement belongs to another space'; end if;
  if tg_op = 'INSERT' and auth.uid() is not null then new.created_by := auth.uid(); end if;
  return new;
end $$;

create or replace function public.fin_check_split()
returns trigger language plpgsql security definer set search_path = public as $$
declare tx record;
begin
  if not exists (select 1 from public.profiles where id = new.paid_by) or not exists (select 1 from public.profiles where id = new.other_user) then
    raise exception 'Splits are between the two of you';
  end if;
  if new.category_id is not null and not exists (select 1 from public.fin_categories where id = new.category_id and visibility = 'shared') then
    raise exception 'A split needs a shared category';
  end if;
  if new.transaction_id is not null then
    select visibility, owner_id, kind, amount, currency into tx from public.fin_transactions where id = new.transaction_id;
    if tx.kind <> 'expense' then raise exception 'A split points to an expense'; end if;
    if tx.visibility = 'personal' and tx.owner_id <> new.paid_by then raise exception 'Only the payer''s own expense can be split'; end if;
    if tx.visibility = 'personal' and auth.uid() is not null and tx.owner_id <> auth.uid() and tg_op = 'INSERT' then raise exception 'Only the payer can split their own expense'; end if;
    if tx.amount <> new.total or tx.currency <> new.currency then raise exception 'The split must match the expense (% %)', tx.amount, tx.currency; end if;
  end if;
  if tg_op = 'INSERT' and auth.uid() is not null then new.created_by := auth.uid(); end if;
  if tg_op = 'UPDATE' then
    if auth.uid() is not null then new.updated_by := auth.uid(); new.created_by := old.created_by; end if;
    new.updated_at := now();
  end if;
  return new;
end $$;

create or replace function public.fin_check_settlement()
returns trigger language plpgsql security definer set search_path = public as $$
declare tx record;
begin
  if not exists (select 1 from public.profiles where id = new.from_user) or not exists (select 1 from public.profiles where id = new.to_user) then
    raise exception 'Settlements are between the two of you';
  end if;
  if new.from_tx is not null then
    select owner_id, visibility, kind, direction into tx from public.fin_transactions where id = new.from_tx;
    if tx.kind <> 'settlement' or tx.direction <> 'out' or (tx.visibility = 'personal' and tx.owner_id <> new.from_user) then raise exception 'from_tx must be the payer''s outgoing settlement'; end if;
  end if;
  if new.to_tx is not null then
    select owner_id, visibility, kind, direction into tx from public.fin_transactions where id = new.to_tx;
    if tx.kind <> 'settlement' or tx.direction <> 'in' or (tx.visibility = 'personal' and tx.owner_id <> new.to_user) then raise exception 'to_tx must be the receiver''s incoming settlement'; end if;
  end if;
  if tg_op = 'INSERT' and auth.uid() is not null then new.created_by := auth.uid(); end if;
  if tg_op = 'UPDATE' then
    if auth.uid() is not null then new.updated_by := auth.uid(); new.created_by := old.created_by; end if;
    new.updated_at := now();
  end if;
  return new;
end $$;

create or replace function public.fin_stamp_simple()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
  else
    if auth.uid() is not null then new.created_by := old.created_by; end if;
    new.updated_at := now();
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  -- owned tables: owner/audit stamps + space checks
  foreach t in array array['fin_accounts','fin_categories','fin_budgets','fin_goals','fin_recurring','fin_imports','fin_transactions','fin_scenarios'] loop
    execute format('drop trigger if exists fin_stamp on public.%I', t);
    execute format('create trigger fin_stamp before insert or update on public.%I for each row execute function public.fin_stamp()', t);
  end loop;
  -- named so it runs after fin_stamp (same-event triggers fire in name order): the owner it checks is the real one
  foreach t in array array['fin_transactions','fin_recurring','fin_goals','fin_imports','fin_categories'] loop
    execute format('drop trigger if exists fin_zcheck_refs on public.%I', t);
    execute format('create trigger fin_zcheck_refs before insert or update on public.%I for each row execute function public.fin_check_refs()', t);
  end loop;
  foreach t in array array['fin_budget_amounts','fin_fx_rates'] loop
    execute format('drop trigger if exists fin_stamp on public.%I', t);
    execute format('create trigger fin_stamp before insert or update on public.%I for each row execute function public.fin_stamp_simple()', t);
  end loop;
  -- updated_at kept current on every table (backups use it to detect changes made while they run)
  foreach t in array array['fin_accounts','fin_categories','fin_budgets','fin_budget_amounts','fin_goals','fin_goal_entries','fin_recurring',
                           'fin_imports','fin_transactions','fin_splits','fin_settlements','fin_scenarios','fin_fx_rates'] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$I', t);
    execute format('create trigger touch_%1$s before update on public.%1$I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

drop trigger if exists fin_transfer_pair on public.fin_transactions;
create constraint trigger fin_transfer_pair after insert or update or delete on public.fin_transactions
  deferrable initially deferred for each row execute function public.fin_check_transfer();
drop trigger if exists fin_check_entry on public.fin_goal_entries;
create trigger fin_check_entry before insert or update on public.fin_goal_entries for each row execute function public.fin_check_entry();
drop trigger if exists fin_check_split on public.fin_splits;
create trigger fin_check_split before insert or update on public.fin_splits for each row execute function public.fin_check_split();
drop trigger if exists fin_check_settlement on public.fin_settlements;
create trigger fin_check_settlement before insert or update on public.fin_settlements for each row execute function public.fin_check_settlement();

-- ---------------------------------------------------------------- default categories (shared; only if absent)
insert into public.fin_categories (visibility, kind, name, color, icon, position)
select 'shared', v.kind, v.name, v.color, v.icon, v.position from (values
  ('income', 'Salary', '#4f9a6a', 'briefcase', 1), ('income', 'Freelance', '#3f9c9c', 'laptop', 2),
  ('income', 'Investments', '#6b7fa8', 'trending-up', 3), ('income', 'Gifts', '#c2607e', 'gift', 4),
  ('income', 'Refunds', '#7aa65a', 'undo-2', 5), ('income', 'Other income', '#7c8aa5', 'plus-circle', 6),
  ('expense', 'Housing', '#8a5fb0', 'home', 1), ('expense', 'Utilities', '#4f8fb5', 'plug', 2),
  ('expense', 'Groceries', '#5e9e5a', 'shopping-cart', 3), ('expense', 'Restaurants', '#c0603c', 'utensils', 4),
  ('expense', 'Transport', '#6b7fa8', 'bus', 5), ('expense', 'Fuel', '#b9873a', 'fuel', 6),
  ('expense', 'Shopping', '#c2607e', 'shopping-bag', 7), ('expense', 'Health', '#4f9a6a', 'heart-pulse', 8),
  ('expense', 'Entertainment', '#d08a3c', 'film', 9), ('expense', 'Travel', '#3f9c9c', 'plane', 10),
  ('expense', 'Subscriptions', '#7d6bb3', 'repeat', 11), ('expense', 'Education', '#4f8fb5', 'graduation-cap', 12),
  ('expense', 'Personal care', '#c99a2e', 'sparkles', 13), ('expense', 'Gifts', '#c2607e', 'gift', 14),
  ('expense', 'Pets', '#b9873a', 'paw-print', 15), ('expense', 'Other', '#7c8aa5', 'circle-ellipsis', 16)
) as v(kind, name, color, icon, position)
where not exists (select 1 from public.fin_categories c where c.visibility = 'shared' and c.kind = v.kind and c.parent_id is null and lower(c.name) = lower(v.name));

-- ---------------------------------------------------------------- grants, RLS, realtime
do $$
declare t text;
begin
  foreach t in array array['fin_accounts','fin_categories','fin_budgets','fin_budget_amounts','fin_goals','fin_goal_entries','fin_recurring',
                           'fin_imports','fin_transactions','fin_splits','fin_settlements','fin_scenarios','fin_fx_rates'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('alter table public.%I enable row level security', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;

  -- owned rows: personal → owner only; shared → both members
  foreach t in array array['fin_accounts','fin_categories','fin_budgets','fin_goals','fin_recurring','fin_imports','fin_transactions','fin_scenarios'] loop
    execute format('drop policy if exists "fin read" on public.%I', t);
    execute format('create policy "fin read" on public.%I for select to authenticated using (public.fin_visible(visibility, owner_id))', t);
    execute format('drop policy if exists "fin insert" on public.%I', t);
    execute format('create policy "fin insert" on public.%I for insert to authenticated with check (public.is_member() and (visibility = ''shared'' or owner_id = auth.uid()))', t);
    execute format('drop policy if exists "fin update" on public.%I', t);
    execute format('create policy "fin update" on public.%I for update to authenticated using (public.fin_visible(visibility, owner_id)) with check (public.is_member() and (visibility = ''shared'' or owner_id = auth.uid()))', t);
    execute format('drop policy if exists "fin delete" on public.%I', t);
    execute format('create policy "fin delete" on public.%I for delete to authenticated using (public.fin_visible(visibility, owner_id))', t);
  end loop;

  -- shared-only tables
  foreach t in array array['fin_splits','fin_settlements','fin_fx_rates'] loop
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('create policy "members read" on public.%I for select to authenticated using (public.is_member())', t);
    execute format('drop policy if exists "members write" on public.%I', t);
    execute format('create policy "members write" on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
  end loop;
end $$;

-- exchange rates are never rewritten: no updates; only manual ones can be deleted
drop policy if exists "members write" on public.fin_fx_rates;
drop policy if exists "fx insert" on public.fin_fx_rates;
create policy "fx insert" on public.fin_fx_rates for insert to authenticated with check (public.is_member());
drop policy if exists "fx delete manual" on public.fin_fx_rates;
create policy "fx delete manual" on public.fin_fx_rates for delete to authenticated using (public.is_member() and source = 'manual');
revoke update on public.fin_fx_rates from authenticated;

-- children inherit their parent's privacy
drop policy if exists "via budget" on public.fin_budget_amounts;
create policy "via budget" on public.fin_budget_amounts for all to authenticated
  using (exists (select 1 from public.fin_budgets b where b.id = budget_id and public.fin_visible(b.visibility, b.owner_id)))
  with check (exists (select 1 from public.fin_budgets b where b.id = budget_id and public.fin_visible(b.visibility, b.owner_id)));
drop policy if exists "via goal" on public.fin_goal_entries;
create policy "via goal" on public.fin_goal_entries for all to authenticated
  using (exists (select 1 from public.fin_goals g where g.id = goal_id and public.fin_visible(g.visibility, g.owner_id)))
  with check (exists (select 1 from public.fin_goals g where g.id = goal_id and public.fin_visible(g.visibility, g.owner_id)));

-- ---------------------------------------------------------------- Storage: private bucket "finance"
--   shared/…              → both members
--   personal/<user id>/…  → that person only
-- These are new policies for a new bucket; the "vision" bucket's policies are not touched.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('finance', 'finance', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;

create or replace function public.fin_storage_ok(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_member() and (
    split_part(p_name, '/', 1) = 'shared'
    or (split_part(p_name, '/', 1) = 'personal' and split_part(p_name, '/', 2) = auth.uid()::text)
  );
$$;
grant execute on function public.fin_storage_ok(text) to authenticated;

drop policy if exists "finance read"   on storage.objects;
drop policy if exists "finance upload" on storage.objects;
drop policy if exists "finance update" on storage.objects;
drop policy if exists "finance delete" on storage.objects;
create policy "finance read"   on storage.objects for select to authenticated using (bucket_id = 'finance' and public.fin_storage_ok(name));
create policy "finance upload" on storage.objects for insert to authenticated with check (bucket_id = 'finance' and public.fin_storage_ok(name));
create policy "finance update" on storage.objects for update to authenticated using (bucket_id = 'finance' and public.fin_storage_ok(name)) with check (bucket_id = 'finance' and public.fin_storage_ok(name));
create policy "finance delete" on storage.objects for delete to authenticated using (bucket_id = 'finance' and public.fin_storage_ok(name));

commit;
