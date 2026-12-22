-- ============================================================================
-- 012 — OURS Phase 6: Our Future (Future Letters, Our Experiences, Our Rewards).
--
-- ADDITIVE ONLY. Nothing existing is removed, renamed or rewritten:
--   • 8 new tables: future_letters, future_letter_details, future_letter_parts,
--     future_letter_files, future_letter_marks, experience_categories, rewards,
--     reward_redemptions;
--   • new optional (empty) columns on bucket_list_items (the Bucket List becomes
--     "Our Experiences" — same rows, same ids), memories.experience_id and
--     fin_transactions.experience_id;
--   • one new private Storage bucket "letters" and its policies.
-- Existing policies (including the "vision" and "finance" buckets) are not touched.
-- One transaction; safe to run more than once.
--
-- FUTURE LETTERS — how the lock works
--   The envelope (future_letters) holds no title and no text. Title, text, links and
--   attachments live in separate tables that are returned only when
--   letter_readable(letter_id) is true, and that function compares the opening time
--   with the DATABASE clock (now()). The browser's clock is never consulted, nothing
--   has to run at midnight, and the content tables are not sent over Realtime.
--
--     type          draft                     sealed, before the date          after the date
--     personal      author                    nobody (not even the author)     author
--     to_partner    author (other: no trace)  author; recipient sees envelope  author + recipient
--     shared        both write their part     nobody                           both
--
--   Text can only be written while the letter is a draft, each person only their own
--   part. Sealing, "ready" and unsealing happen only through the functions below;
--   users have no UPDATE right on the status columns at all (column privileges).
--   NOTE: whoever has access to the Supabase dashboard or the service-role key can
--   still read every row — row-level security protects against the app and its API,
--   not against the owner of the project.
-- ============================================================================
begin;

-- ---------------------------------------------------------------- experience categories
create table if not exists public.experience_categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  color      text not null default '#7c8aa5' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon       text,
  position   double precision not null default 0,
  is_default boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- Bucket List → Our Experiences (new optional columns)
alter table public.bucket_list_items add column if not exists status          text;
alter table public.bucket_list_items add column if not exists category_id     uuid references public.experience_categories(id) on delete set null;
alter table public.bucket_list_items add column if not exists priority        text;
alter table public.bucket_list_items add column if not exists owner           text not null default 'shared';
alter table public.bucket_list_items add column if not exists cover_path      text;
alter table public.bucket_list_items add column if not exists target_date     date;
alter table public.bucket_list_items add column if not exists estimated_budget numeric(14, 2);
alter table public.bucket_list_items add column if not exists actual_cost     numeric(14, 2);
alter table public.bucket_list_items add column if not exists currency        text;
alter table public.bucket_list_items add column if not exists location        text;
alter table public.bucket_list_items add column if not exists place_id        uuid references public.map_places(id) on delete set null;
alter table public.bucket_list_items add column if not exists event_id        uuid references public.calendar_events(id) on delete set null;
alter table public.bucket_list_items add column if not exists dream_id        uuid references public.dream_jar_items(id) on delete set null;
alter table public.bucket_list_items add column if not exists objective_id    uuid references public.objectives(id) on delete set null;
alter table public.bucket_list_items add column if not exists fin_goal_id     uuid references public.fin_goals(id) on delete set null;
alter table public.bucket_list_items add column if not exists outcome_notes   text;
alter table public.bucket_list_items add column if not exists completed_on    date;
alter table public.bucket_list_items add column if not exists archived_at     timestamptz;
alter table public.bucket_list_items add column if not exists updated_by      uuid references public.profiles(id) on delete set null;
do $$ begin
  alter table public.bucket_list_items add constraint bucket_list_items_status_check
    check (status is null or status in ('idea', 'planned', 'booked', 'in_progress', 'completed', 'cancelled', 'postponed'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.bucket_list_items add constraint bucket_list_items_priority_check
    check (priority is null or priority in ('low', 'medium', 'high'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.bucket_list_items add constraint bucket_list_items_owner_check check (owner in ('blue', 'green', 'shared'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.bucket_list_items add constraint bucket_list_items_money_check
    check ((estimated_budget is null or estimated_budget >= 0) and (actual_cost is null or actual_cost >= 0)
           and (currency is null or currency ~ '^[A-Z]{3}$'));
exception when duplicate_object then null; end $$;
create index if not exists bucket_list_items_status_idx on public.bucket_list_items(status);
create index if not exists bucket_list_items_place_idx  on public.bucket_list_items(place_id);
create index if not exists bucket_list_items_event_idx  on public.bucket_list_items(event_id);
create index if not exists bucket_list_items_dream_idx  on public.bucket_list_items(dream_id);

-- "done" (used by badges and Wrapped) always follows the status, and the other way round
create or replace function public.experience_sync_done()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if new.status = 'completed' then
      new.done := true;
      new.done_at := coalesce(new.done_at, now());
      new.completed_on := coalesce(new.completed_on, (new.done_at)::date);
    elsif new.status is not null then
      new.done := false;
      new.done_at := null;
      new.completed_on := null;
    end if;
  elsif new.done is distinct from old.done then          -- ticked or unticked in the old way
    if new.done then
      new.status := case when new.status is null then null else 'completed' end;
      new.done_at := coalesce(new.done_at, now());
      if new.status = 'completed' then new.completed_on := coalesce(new.completed_on, new.done_at::date); end if;
    else
      if new.status = 'completed' then new.status := 'planned'; end if;
      new.done_at := null;
      new.completed_on := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists experience_sync_done on public.bucket_list_items;
create trigger experience_sync_done before insert or update on public.bucket_list_items
  for each row execute function public.experience_sync_done();

-- ---------------------------------------------------------------- links from existing tables
alter table public.memories         add column if not exists experience_id uuid references public.bucket_list_items(id) on delete set null;
alter table public.fin_transactions add column if not exists experience_id uuid references public.bucket_list_items(id) on delete set null;
create index if not exists memories_experience_idx         on public.memories(experience_id);
create index if not exists fin_transactions_experience_idx on public.fin_transactions(experience_id);

-- ---------------------------------------------------------------- rewards
create table if not exists public.rewards (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (length(trim(name)) > 0),
  description    text,
  image_path     text,
  category       text,
  owner          text not null default 'shared' check (owner in ('blue', 'green', 'shared')),
  estimated_cost numeric(14, 2) check (estimated_cost is null or estimated_cost >= 0),
  currency       text check (currency is null or currency ~ '^[A-Z]{3}$'),
  effort         text check (effort is null or effort in ('small', 'medium', 'big')),
  condition_kind text not null default 'manual' check (condition_kind in ('manual', 'objective', 'milestone', 'experience', 'badge')),
  objective_id   uuid references public.objectives(id) on delete set null,
  milestone_id   uuid references public.goal_milestones(id) on delete set null,
  experience_id  uuid references public.bucket_list_items(id) on delete set null,
  badge_key      text,
  unlocked_at    timestamptz,             -- set when unlocked by hand
  unlocked_by    uuid references public.profiles(id) on delete set null,
  repeatable     boolean not null default false,
  archived_at    timestamptz,
  notes          text,
  position       double precision not null default 0,
  created_by     uuid references public.profiles(id) on delete set null,
  updated_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.reward_redemptions (
  id             uuid primary key default gen_random_uuid(),
  reward_id      uuid not null references public.rewards(id) on delete restrict,   -- history is kept: archive, don't delete
  redeemed_by    uuid references public.profiles(id) on delete set null,
  redeemed_on    date not null default current_date,
  notes          text,
  transaction_id uuid references public.fin_transactions(id) on delete set null,
  client_key     uuid unique,              -- a double tap can't record two
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists reward_redemptions_reward_idx on public.reward_redemptions(reward_id);

-- a one-off reward can be redeemed once; the reward row is locked so two people can't race
create or replace function public.reward_check_redemption()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from public.rewards where id = new.reward_id for update;
  if r.archived_at is not null then raise exception 'This reward is archived'; end if;
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.redeemed_by := auth.uid(); end if;
    if not r.repeatable and exists (select 1 from public.reward_redemptions x where x.reward_id = new.reward_id) then
      raise exception 'This reward has already been redeemed';
    end if;
  elsif new.reward_id <> old.reward_id then
    raise exception 'A redemption can''t move to another reward';
  end if;
  return new;
end $$;
drop trigger if exists reward_check_redemption on public.reward_redemptions;
create trigger reward_check_redemption before insert or update on public.reward_redemptions
  for each row execute function public.reward_check_redemption();

-- ---------------------------------------------------------------- future letters: the envelope
create table if not exists public.future_letters (
  id             uuid primary key default gen_random_uuid(),
  kind           text not null check (kind in ('personal', 'to_partner', 'shared')),
  author_id      uuid references public.profiles(id),
  recipient_id   uuid references public.profiles(id),
  status         text not null default 'draft' check (status in ('draft', 'sealed')),
  unlock_date    date not null,
  unlock_tz      text not null,
  unlock_at      timestamptz not null,     -- worked out here: 00:00 of unlock_date in unlock_tz
  occasion       text not null default 'date' check (occasion in ('end_2027', 'birthday', 'anniversary', 'milestone', 'date')),
  occasion_label text,
  ready_by       uuid[] not null default '{}',
  sealed_at      timestamptz,
  sealed_by      uuid references public.profiles(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint future_letters_recipient check ((kind = 'to_partner') = (recipient_id is not null))
);
create index if not exists future_letters_unlock_idx on public.future_letters(unlock_at);
create index if not exists future_letters_author_idx on public.future_letters(author_id);

create or replace function public.future_letters_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from pg_timezone_names where name = new.unlock_tz) then
    raise exception 'Unknown time zone %', new.unlock_tz;
  end if;
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.author_id := auth.uid(); end if;
    if new.author_id is null then raise exception 'A letter needs an author'; end if;
    new.status := 'draft'; new.ready_by := '{}'; new.sealed_at := null; new.sealed_by := null;
    if new.kind = 'to_partner' and (new.recipient_id = new.author_id
        or not exists (select 1 from public.profiles where id = new.recipient_id)) then
      raise exception 'A letter to the other person needs the other person as recipient';
    end if;
  else
    if new.kind <> old.kind or new.author_id is distinct from old.author_id
       or new.recipient_id is distinct from old.recipient_id or new.created_at <> old.created_at then
      raise exception 'The type, author and recipient of a letter can''t be changed';
    end if;
    if old.status = 'sealed' and (new.unlock_date <> old.unlock_date or new.unlock_tz <> old.unlock_tz
        or new.occasion <> old.occasion or new.occasion_label is distinct from old.occasion_label) then
      raise exception 'A sealed letter can''t be changed';
    end if;
    -- changing the date of a shared draft cancels the "ready" marks
    if old.status = 'draft' and new.status = 'draft'
       and (new.unlock_date <> old.unlock_date or new.unlock_tz <> old.unlock_tz) then
      new.ready_by := '{}';
    end if;
    new.updated_at := now();
  end if;
  new.unlock_at := (new.unlock_date::timestamp) at time zone new.unlock_tz;
  return new;
end $$;
drop trigger if exists future_letters_guard on public.future_letters;
create trigger future_letters_guard before insert or update on public.future_letters
  for each row execute function public.future_letters_guard();

-- may the current user see the envelope?
create or replace function public.letter_visible(p_kind text, p_author uuid, p_recipient uuid, p_status text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_member() and (
    p_author = auth.uid()
    or p_kind = 'shared'
    or (p_kind = 'to_partner' and p_recipient = auth.uid() and p_status = 'sealed'));
$$;

-- may the current user read the CONTENT now? (database clock only)
create or replace function public.letter_readable(p_letter uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.future_letters l
    where l.id = p_letter and public.is_member() and (
      (l.status = 'draft' and (l.author_id = auth.uid() or l.kind = 'shared'))
      or (l.status = 'sealed' and l.kind = 'to_partner' and l.author_id = auth.uid())
      or (l.status = 'sealed' and now() >= l.unlock_at and (
            (l.kind = 'personal'   and l.author_id = auth.uid())
         or (l.kind = 'to_partner' and l.recipient_id = auth.uid())
         or  l.kind = 'shared'))));
$$;

-- may the current user write content? (drafts only)
create or replace function public.letter_writable(p_letter uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.future_letters l
    where l.id = p_letter and public.is_member() and l.status = 'draft'
      and (l.author_id = auth.uid() or l.kind = 'shared'));
$$;

-- may the current user delete the letter? (author; a draft, or once it has opened)
create or replace function public.letter_deletable(p_letter uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.future_letters l
    where l.id = p_letter and public.is_member() and l.author_id = auth.uid()
      and (l.status = 'draft' or now() >= l.unlock_at));
$$;

-- ---------------------------------------------------------------- future letters: the content
create table if not exists public.future_letter_details (
  id            uuid primary key default gen_random_uuid(),
  letter_id     uuid not null unique references public.future_letters(id) on delete cascade,
  title         text not null default '' check (length(title) <= 200),
  tags          text[] not null default '{}',
  cover_path    text,
  objective_id  uuid references public.objectives(id) on delete set null,
  dream_id      uuid references public.dream_jar_items(id) on delete set null,
  experience_id uuid references public.bucket_list_items(id) on delete set null,
  updated_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.future_letter_parts (
  id         uuid primary key default gen_random_uuid(),
  letter_id  uuid not null references public.future_letters(id) on delete cascade,
  writer_id  uuid references public.profiles(id),
  body       text not null default '' check (length(body) <= 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (letter_id, writer_id)
);

create table if not exists public.future_letter_files (
  id         uuid primary key default gen_random_uuid(),
  letter_id  uuid not null references public.future_letters(id) on delete cascade,
  path       text not null unique,         -- 'letters/<letter id>/<file>' (the object is <letter id>/<file> in the "letters" bucket)
  name       text,
  mime       text,
  size       bigint,
  added_by   uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists future_letter_files_letter_idx on public.future_letter_files(letter_id);

-- each person's own marks (opened, archived) — never anyone else's
create table if not exists public.future_letter_marks (
  id          uuid primary key default gen_random_uuid(),
  letter_id   uuid not null references public.future_letters(id) on delete cascade,
  user_id     uuid references public.profiles(id),
  opened_at   timestamptz,
  archived_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (letter_id, user_id)
);

-- writer/adder/user is always the signed-in person; content edits cancel "ready" marks
create or replace function public.letter_content_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'future_letter_parts' then
    if tg_op = 'INSERT' then
      if auth.uid() is not null then new.writer_id := auth.uid(); end if;
    elsif new.writer_id is distinct from old.writer_id or new.letter_id <> old.letter_id then
      raise exception 'A part can''t change hands';
    end if;
  elsif tg_table_name = 'future_letter_files' then
    if tg_op = 'INSERT' then
      if auth.uid() is not null then new.added_by := auth.uid(); end if;
      if split_part(new.path, '/', 1) <> 'letters' or split_part(new.path, '/', 2) <> new.letter_id::text then
        raise exception 'Attachments must be stored in the letter''s own folder';
      end if;
    elsif new.path <> old.path or new.letter_id <> old.letter_id then
      raise exception 'An attachment can''t move';
    end if;
  elsif tg_table_name = 'future_letter_details' then
    if auth.uid() is not null then new.updated_by := auth.uid(); end if;
    if tg_op = 'UPDATE' and new.letter_id <> old.letter_id then raise exception 'Details can''t move'; end if;
  elsif tg_table_name = 'future_letter_marks' then
    if tg_op = 'INSERT' then
      if auth.uid() is not null then new.user_id := auth.uid(); end if;
    elsif new.user_id is distinct from old.user_id or new.letter_id <> old.letter_id then
      raise exception 'Marks can''t change hands';
    end if;
  end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  if tg_table_name <> 'future_letter_marks' then
    update public.future_letters set ready_by = '{}' where id = new.letter_id and status = 'draft' and ready_by <> '{}';
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['future_letter_details','future_letter_parts','future_letter_files','future_letter_marks'] loop
    execute format('drop trigger if exists letter_content_stamp on public.%I', t);
    execute format('create trigger letter_content_stamp before insert or update on public.%I for each row execute function public.letter_content_stamp()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- state changes (the only way to seal / unseal)
create or replace function public.letter_has_text(p_letter uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.future_letter_parts where letter_id = p_letter and length(trim(body)) > 0)
      or exists (select 1 from public.future_letter_files where letter_id = p_letter);
$$;

-- personal and to_partner letters: the author seals
create or replace function public.letter_seal(p_letter uuid)
returns public.future_letters language plpgsql security definer set search_path = public as $$
declare l public.future_letters;
begin
  select * into l from public.future_letters where id = p_letter for update;
  if l.id is null or not public.is_member() or l.author_id <> auth.uid() then raise exception 'Letter not found'; end if;
  if l.kind = 'shared' then raise exception 'A shared letter is sealed when both of you mark it ready'; end if;
  if l.status <> 'draft' then raise exception 'This letter is already sealed'; end if;
  if l.unlock_at <= now() then raise exception 'The opening date must be in the future'; end if;
  if not public.letter_has_text(p_letter) then raise exception 'Write something before sealing'; end if;
  update public.future_letters set status = 'sealed', sealed_at = now(), sealed_by = auth.uid(), ready_by = '{}'
   where id = p_letter returning * into l;
  return l;
end $$;

-- shared letters: each marks "ready"; when both have, it is sealed
create or replace function public.letter_set_ready(p_letter uuid, p_ready boolean)
returns public.future_letters language plpgsql security definer set search_path = public as $$
declare l public.future_letters; r uuid[];
begin
  select * into l from public.future_letters where id = p_letter for update;
  if l.id is null or not public.is_member() or l.kind <> 'shared' then raise exception 'Letter not found'; end if;
  if l.status <> 'draft' then raise exception 'This letter is already sealed'; end if;
  if p_ready then
    if l.unlock_at <= now() then raise exception 'The opening date must be in the future'; end if;
    if not public.letter_has_text(p_letter) then raise exception 'Write something before sealing'; end if;
    r := array(select distinct x from unnest(l.ready_by || auth.uid()) x);
  else
    r := array_remove(l.ready_by, auth.uid());
  end if;
  if not exists (select 1 from public.profiles p where not (p.id = any (r))) then
    update public.future_letters set status = 'sealed', sealed_at = now(), sealed_by = auth.uid(), ready_by = r
     where id = p_letter returning * into l;
  else
    update public.future_letters set ready_by = r where id = p_letter returning * into l;
  end if;
  return l;
end $$;

-- the author can take back a personal or to_partner letter before its date (never a shared one)
create or replace function public.letter_unseal(p_letter uuid)
returns public.future_letters language plpgsql security definer set search_path = public as $$
declare l public.future_letters;
begin
  select * into l from public.future_letters where id = p_letter for update;
  if l.id is null or not public.is_member() or l.author_id <> auth.uid() then raise exception 'Letter not found'; end if;
  if l.kind = 'shared' then raise exception 'A shared letter can''t be unsealed'; end if;
  if l.status <> 'sealed' then raise exception 'This letter isn''t sealed'; end if;
  if now() >= l.unlock_at then raise exception 'This letter has already opened'; end if;
  update public.future_letters set status = 'draft', sealed_at = null, sealed_by = null, ready_by = '{}'
   where id = p_letter returning * into l;
  return l;
end $$;

-- the server's own time, for the countdown (the lock never depends on it)
create or replace function public.server_now()
returns timestamptz language sql stable as $$ select now(); $$;

-- ---------------------------------------------------------------- touch triggers
do $$
declare t text;
begin
  foreach t in array array['experience_categories','rewards','reward_redemptions','future_letters','future_letter_details',
                           'future_letter_parts','future_letter_files','future_letter_marks'] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$I', t);
    execute format('create trigger touch_%1$s before update on public.%1$I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- default experience categories (only if absent)
insert into public.experience_categories (name, color, icon, position, is_default)
select v.name, v.color, v.icon, v.position, true from (values
  ('Travel', '#3f9c9c', 'plane', 1), ('Adventures', '#c0603c', 'mountain', 2), ('Romantic', '#c2607e', 'heart', 3),
  ('Food & restaurants', '#d08a3c', 'utensils', 4), ('Nature', '#5e9e5a', 'trees', 5), ('Culture', '#8a5fb0', 'landmark', 6),
  ('Entertainment', '#d0a23c', 'ticket', 7), ('Personal growth', '#4f9a6a', 'sprout', 8), ('Learning', '#4f8fb5', 'graduation-cap', 9),
  ('Celebrations', '#c99a2e', 'party-popper', 10), ('Challenges', '#b9573a', 'flag', 11), ('Other', '#7c8aa5', 'circle-ellipsis', 12)
) as v(name, color, icon, position)
where not exists (select 1 from public.experience_categories c where lower(c.name) = lower(v.name));

-- ---------------------------------------------------------------- grants, RLS, realtime
do $$
declare t text;
begin
  foreach t in array array['experience_categories','rewards','reward_redemptions','future_letters','future_letter_details',
                           'future_letter_parts','future_letter_files','future_letter_marks'] loop
    execute format('grant select, insert, delete on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
  -- shared tables: both members
  foreach t in array array['experience_categories','rewards','reward_redemptions'] loop
    execute format('grant update on public.%I to authenticated', t);
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('create policy "members read" on public.%I for select to authenticated using (public.is_member())', t);
    execute format('drop policy if exists "members write" on public.%I', t);
    execute format('create policy "members write" on public.%I for all to authenticated using (public.is_member()) with check (public.is_member())', t);
  end loop;
  -- Realtime: the envelopes and marks only. The content tables are never published.
  foreach t in array array['experience_categories','rewards','reward_redemptions','future_letters','future_letter_marks'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- envelopes: users may only edit the date fields of their own drafts; status columns only via the functions
revoke update on public.future_letters from authenticated;
grant update (unlock_date, unlock_tz, occasion, occasion_label) on public.future_letters to authenticated;
drop policy if exists "letter read" on public.future_letters;
create policy "letter read" on public.future_letters for select to authenticated
  using (public.letter_visible(kind, author_id, recipient_id, status));
drop policy if exists "letter insert" on public.future_letters;
create policy "letter insert" on public.future_letters for insert to authenticated
  with check (public.is_member() and author_id = auth.uid() and status = 'draft');
drop policy if exists "letter update" on public.future_letters;
create policy "letter update" on public.future_letters for update to authenticated
  using (public.is_member() and status = 'draft' and (author_id = auth.uid() or kind = 'shared'))
  with check (public.is_member() and status = 'draft');
drop policy if exists "letter delete" on public.future_letters;
create policy "letter delete" on public.future_letters for delete to authenticated using (public.letter_deletable(id));

-- content: read when letter_readable (database clock); write only drafts, only your own part
grant update on public.future_letter_details, public.future_letter_parts, public.future_letter_marks to authenticated;
drop policy if exists "letter content read" on public.future_letter_details;
create policy "letter content read" on public.future_letter_details for select to authenticated using (public.letter_readable(letter_id));
drop policy if exists "letter content write" on public.future_letter_details;
create policy "letter content write" on public.future_letter_details for insert to authenticated with check (public.letter_writable(letter_id));
drop policy if exists "letter content update" on public.future_letter_details;
create policy "letter content update" on public.future_letter_details for update to authenticated
  using (public.letter_writable(letter_id)) with check (public.letter_writable(letter_id));
drop policy if exists "letter content delete" on public.future_letter_details;
create policy "letter content delete" on public.future_letter_details for delete to authenticated using (public.letter_writable(letter_id));

drop policy if exists "letter part read" on public.future_letter_parts;
create policy "letter part read" on public.future_letter_parts for select to authenticated using (public.letter_readable(letter_id));
drop policy if exists "letter part insert" on public.future_letter_parts;
create policy "letter part insert" on public.future_letter_parts for insert to authenticated
  with check (public.letter_writable(letter_id) and writer_id = auth.uid());
drop policy if exists "letter part update" on public.future_letter_parts;
create policy "letter part update" on public.future_letter_parts for update to authenticated
  using (public.letter_writable(letter_id) and writer_id = auth.uid())
  with check (public.letter_writable(letter_id) and writer_id = auth.uid());
drop policy if exists "letter part delete" on public.future_letter_parts;
create policy "letter part delete" on public.future_letter_parts for delete to authenticated
  using (public.letter_writable(letter_id) and writer_id = auth.uid());

drop policy if exists "letter file read" on public.future_letter_files;
create policy "letter file read" on public.future_letter_files for select to authenticated using (public.letter_readable(letter_id));
drop policy if exists "letter file insert" on public.future_letter_files;
create policy "letter file insert" on public.future_letter_files for insert to authenticated
  with check (public.letter_writable(letter_id) and added_by = auth.uid());
drop policy if exists "letter file delete" on public.future_letter_files;
create policy "letter file delete" on public.future_letter_files for delete to authenticated using (public.letter_writable(letter_id));

drop policy if exists "letter marks own" on public.future_letter_marks;
create policy "letter marks own" on public.future_letter_marks for all to authenticated
  using (public.is_member() and user_id = auth.uid())
  with check (public.is_member() and user_id = auth.uid()
              and exists (select 1 from public.future_letters l where l.id = letter_id
                          and public.letter_visible(l.kind, l.author_id, l.recipient_id, l.status)));

-- functions: members only, never anonymous visitors
do $$
declare f text;
begin
  foreach f in array array['letter_visible(text,uuid,uuid,text)','letter_readable(uuid)','letter_writable(uuid)','letter_deletable(uuid)',
                           'letter_has_text(uuid)','letter_seal(uuid)','letter_set_ready(uuid,boolean)','letter_unseal(uuid)','server_now()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------- Storage: private bucket "letters"
--   <letter id>/<file> → readable exactly when the letter's content is (letter_readable),
--   uploaded only to drafts you can write, removed only while writable or by the author once deletable.
-- New policies for a new bucket; the "vision" and "finance" buckets are not touched.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('letters', 'letters', false, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/gif', 'application/pdf', 'audio/mpeg', 'audio/mp4'])
on conflict (id) do nothing;

create or replace function public.letter_storage_id(p_name text)
returns uuid language sql immutable as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p_name, '/', 1)::uuid end;
$$;
grant execute on function public.letter_storage_id(text) to authenticated;

drop policy if exists "letters read"   on storage.objects;
drop policy if exists "letters upload" on storage.objects;
drop policy if exists "letters delete" on storage.objects;
create policy "letters read"   on storage.objects for select to authenticated
  using (bucket_id = 'letters' and public.letter_readable(public.letter_storage_id(name)));
create policy "letters upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'letters' and public.letter_writable(public.letter_storage_id(name)));
create policy "letters delete" on storage.objects for delete to authenticated
  using (bucket_id = 'letters' and (public.letter_writable(public.letter_storage_id(name))
                                    or public.letter_deletable(public.letter_storage_id(name))));

commit;
