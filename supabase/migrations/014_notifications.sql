-- =====================================================================================
-- 014 — OURS 2.0 · Phase 1, Stage 3: notifications (database only)   (version 4.1, 29 Dec 2026)
-- PROPOSAL — tested only on local PostgreSQL 17.12 test databases. Do NOT run it until it is
-- approved and:
--   1) ours_schema_check_after_013.sql shows 001–013 as APPLIED,
--   2) both of you have made a fresh in-app backup (Settings → Backup & Data Protection).
--      That backup is NOT a complete PostgreSQL backup; this migration only ADDS objects.
--
-- What it adds (no existing row is changed or deleted, no existing policy, grant or function
-- is changed):
--   tables     notifications         the in-app inbox (one row per recipient and event)
--              notification_prefs    one row per person: category switches, push on/off,
--                                    quiet hours, time zone, lock-screen preview
--              push_subscriptions    the devices that may receive push (Stage 4 will use them)
--   functions  notify()                       internal: the only way a notification is created
--              notification_mark_read(uuid)   mark one of MY notifications as read
--              notification_mark_all_read()   mark all of MY notifications as read
--              push_subscribe(...)            register this device for push (for me)
--              push_unsubscribe(text)         forget this device (mine only)
--              notify_on_*()                  four trigger functions, one per event
--   triggers   on future_letter_marks, bucket_list_items, memories, monthly_reflections
--              (AFTER triggers: they never change or block the row being saved)
--   realtime   notifications is added to supabase_realtime (each person only receives
--              their own rows: Realtime applies the SELECT policy). push_subscriptions is NOT.
--   data       one notification_prefs row with the defaults for each existing profile.
--
-- Events (each one: only for the other person, never for whoever did it, only through the app
-- (a signed-in API request), never for imports/restores done directly in the database, at most
-- once, and with no private content — no letter text, no letter title, no memory caption):
--   letters        the recipient opens a "to_partner" letter that is really readable
--                  (sealed and past its opening time) → its author is told "… opened your letter"
--   adventures     a SHARED adventure is completed → "Our Adventures" / "… completed a shared
--                  adventure." (generic: the adventure's title is never in the notification)
--   memories       SHARED memories added by one person within the same 30 minutes are grouped
--                  into one notification ("… added 3 memories")
--   monthly_reset  the SHARED Monthly Reset of a month is completed for the first time
--
-- Runs in one transaction: either everything is created or nothing is. It refuses to run a
-- second time (it stops with a clear message and changes nothing).
-- Version 4: notifications no longer depend on the device clock. Letters and Monthly Reset have no age
-- test (the event is the state transition); new memories get created_at from PostgreSQL, and a memory
-- re-inserted with an old created_at (undo) is skipped with a WARNING instead of silently (the WARNING
-- only for signed-in app requests; restores done in the database are skipped quietly).
-- It must be run as the role postgres (it checks this first): everything it creates is owned by
-- whoever runs it, and the SECURITY DEFINER functions rely on that owner bypassing RLS. It does
-- NOT change owners afterwards (no ALTER ... OWNER): a wrong role is refused, never corrected.
-- =====================================================================================
begin;

-- ---------------------------------------------------------------- 0 · pre-flight
do $$
begin
  -- who runs this decides who owns everything it creates (8 SECURITY DEFINER functions, 3 tables).
  -- It must be postgres, and postgres must bypass RLS (Supabase: BYPASSRLS; local tests: superuser).
  if current_user <> 'postgres' then
    raise exception '014 must be run as the role postgres (current role: %). Nothing was changed. In the Supabase SQL Editor set the Role selector to "postgres" and run it again.', current_user
      using errcode = '42501';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'postgres' and (rolbypassrls or rolsuper)) then
    raise exception 'The role postgres has neither BYPASSRLS nor SUPERUSER here, so the notification functions could not read the rows they need. Nothing was changed — stop and report it.'
      using errcode = '42501';
  end if;
  if to_regclass('public.notifications') is not null
     or to_regclass('public.notification_prefs') is not null
     or to_regclass('public.push_subscriptions') is not null
     or to_regprocedure('public.notify(uuid,uuid,text,text,text,text,text,text,uuid,text,text)') is not null then
    raise exception '014 is already applied (or partly present). Nothing was changed — stop and report it.';
  end if;
  if to_regprocedure('public.ours_api_role()') is null or to_regclass('ours_admin.acl_snapshot') is null then
    raise exception '013 is not applied. 014 needs it. Nothing was changed — stop and report it.';
  end if;
  if to_regprocedure('public.touch_updated_at()') is null or to_regprocedure('public.is_member()') is null
     or to_regclass('public.future_letter_marks') is null then
    raise exception 'Migrations 001–012 are not all applied. Nothing was changed — stop and report it.';
  end if;
end $$;

-- ---------------------------------------------------------------- 1 · tables
create table if not exists public.notifications (
  id            uuid primary key default gen_random_uuid(),
  recipient_id  uuid not null references public.profiles(id) on delete cascade,
  actor_id      uuid references public.profiles(id) on delete set null,
  category      text not null check (category in ('letters', 'adventures', 'memories', 'monthly_reset')),
  kind          text not null check (kind ~ '^[a-z][a-z_]{1,39}$'),
  title         text not null check (length(btrim(title)) between 1 and 80),
  body          text check (body is null or length(body) <= 240),
  url           text not null default '/' check (length(url) <= 200 and url ~ '^/([^/\\]|$)' and url !~ '[\s\\]'),
  entity_type   text check (entity_type is null or entity_type ~ '^[a-z][a-z_]{1,39}$'),
  entity_id     uuid,
  dedupe_key    text not null check (length(dedupe_key) between 1 and 200),
  group_count   int not null default 1 check (group_count >= 1),
  read_at       timestamptz,
  push_state    text not null default 'skipped' check (push_state in ('pending', 'sent', 'failed', 'skipped')),
  push_attempts int not null default 0 check (push_attempts >= 0),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (recipient_id, dedupe_key),
  check (actor_id is null or actor_id <> recipient_id)
);
create index if not exists notifications_recipient_idx on public.notifications(recipient_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications(recipient_id) where read_at is null;
create index if not exists notifications_push_idx on public.notifications(push_state) where push_state = 'pending';

create table if not exists public.notification_prefs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null unique references public.profiles(id) on delete cascade,
  push_enabled  boolean not null default false,
  categories    jsonb not null default '{"letters": true, "adventures": true, "memories": true, "monthly_reset": true}'::jsonb
                check (jsonb_typeof(categories) = 'object'
                       and not jsonb_path_exists(categories, '$.* ? (@.type() != "boolean")')
                       and length(categories::text) <= 2000),
  quiet_start   time,
  quiet_end     time,
  timezone      text not null default 'Europe/Madrid' check (length(timezone) between 1 and 64),
  show_preview  boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check ((quiet_start is null) = (quiet_end is null))
);

create table if not exists public.push_subscriptions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  endpoint        text not null unique check (length(endpoint) <= 1024 and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[^\s]+$'),
  p256dh          text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}={0,2}$'),
  auth            text not null check (auth ~ '^[A-Za-z0-9_-]{16,32}={0,2}$'),
  device_label    text check (device_label is null or length(device_label) <= 60),
  user_agent      text check (user_agent is null or length(user_agent) <= 300),
  last_success_at timestamptz,
  failures        int not null default 0 check (failures >= 0),
  disabled_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id) where disabled_at is null;

-- updated_at kept current (the backup uses it for change detection)
create trigger touch_notifications before update on public.notifications
  for each row execute function public.touch_updated_at();
create trigger touch_notification_prefs before update on public.notification_prefs
  for each row execute function public.touch_updated_at();
create trigger touch_push_subscriptions before update on public.push_subscriptions
  for each row execute function public.touch_updated_at();

-- a time zone must be one Postgres knows (an unknown one would break quiet hours later)
create or replace function public.notification_prefs_check()
returns trigger language plpgsql set search_path = '' as $$
begin
  begin
    perform now() at time zone new.timezone;
  exception when others then
    raise exception 'Unknown time zone: %', new.timezone using errcode = '22023';
  end;
  return new;
end $$;
create trigger notification_prefs_check before insert or update on public.notification_prefs
  for each row execute function public.notification_prefs_check();

-- ---------------------------------------------------------------- 2 · who may do what
-- New tables get Supabase's default privileges (which include anon). Replace them explicitly.
alter table public.notifications      enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.push_subscriptions enable row level security;

revoke all on public.notifications, public.notification_prefs, public.push_subscriptions from public, anon, authenticated, service_role;

-- notifications: read my own; the only thing I may change is read_at; I can't create or delete any
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy "own notifications read" on public.notifications for select to authenticated
  using (public.is_member() and recipient_id = auth.uid());
create policy "own notifications mark read" on public.notifications for update to authenticated
  using (public.is_member() and recipient_id = auth.uid())
  with check (public.is_member() and recipient_id = auth.uid());

-- notification_prefs: read, create (if missing) and change my own row; never the other person's
grant select on public.notification_prefs to authenticated;
grant insert (user_id, push_enabled, categories, quiet_start, quiet_end, timezone, show_preview) on public.notification_prefs to authenticated;
grant update (push_enabled, categories, quiet_start, quiet_end, timezone, show_preview) on public.notification_prefs to authenticated;
create policy "own prefs read" on public.notification_prefs for select to authenticated
  using (public.is_member() and user_id = auth.uid());
create policy "own prefs create" on public.notification_prefs for insert to authenticated
  with check (public.is_member() and user_id = auth.uid());
create policy "own prefs change" on public.notification_prefs for update to authenticated
  using (public.is_member() and user_id = auth.uid())
  with check (public.is_member() and user_id = auth.uid());

-- push_subscriptions: see and delete my own devices; adding/updating goes through push_subscribe()
grant select, delete on public.push_subscriptions to authenticated;
create policy "own devices read" on public.push_subscriptions for select to authenticated
  using (public.is_member() and user_id = auth.uid());
create policy "own devices delete" on public.push_subscriptions for delete to authenticated
  using (public.is_member() and user_id = auth.uid());

-- service_role (server only — the Stage 4 sender) may manage all three; it bypasses RLS anyway
grant select, insert, update, delete on public.notifications, public.notification_prefs, public.push_subscriptions to service_role;

-- ---------------------------------------------------------------- 3 · notify() — internal only
create or replace function public.notify(
  p_recipient   uuid,
  p_actor       uuid,
  p_category    text,
  p_kind        text,
  p_title       text,
  p_body        text default null,
  p_url         text default '/',
  p_entity_type text default null,
  p_entity_id   uuid default null,
  p_dedupe_key  text default null,
  p_group_title text default null)      -- e.g. 'Paige added {n} memories': group instead of ignoring repeats
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id    uuid;
  v_prefs public.notification_prefs;
  v_push  text;
begin
  if p_recipient is null or not exists (select 1 from public.profiles where id = p_recipient) then
    raise exception 'notify: the recipient must be a member' using errcode = '22023';
  end if;
  if p_actor is not null and not exists (select 1 from public.profiles where id = p_actor) then
    raise exception 'notify: the actor must be a member' using errcode = '22023';
  end if;
  if p_category is null or p_category not in ('letters', 'adventures', 'memories', 'monthly_reset') then
    raise exception 'notify: unknown category %', p_category using errcode = '22023';
  end if;
  if p_kind is null or p_kind !~ '^[a-z][a-z_]{1,39}$' then
    raise exception 'notify: invalid kind' using errcode = '22023';
  end if;
  if p_title is null or length(btrim(p_title)) not between 1 and 80 or length(coalesce(p_body, '')) > 240 then
    raise exception 'notify: title must be 1–80 characters and body at most 240' using errcode = '22023';
  end if;
  if p_url is null or length(p_url) > 200 or p_url !~ '^/([^/\\]|$)' or p_url ~ '[\s\\]' then
    raise exception 'notify: url must be a path inside the app' using errcode = '22023';
  end if;
  if p_dedupe_key is null or length(p_dedupe_key) not between 1 and 200 then
    raise exception 'notify: a dedupe key is required' using errcode = '22023';
  end if;
  if p_group_title is not null and (position('{n}' in p_group_title) = 0 or length(p_group_title) > 70) then
    raise exception 'notify: the group title needs {n} and at most 70 characters' using errcode = '22023';
  end if;

  if p_actor = p_recipient then return null; end if;                 -- never tell people what they did

  select * into v_prefs from public.notification_prefs where user_id = p_recipient;
  if found and coalesce((v_prefs.categories ->> p_category)::boolean, true) = false then
    return null;                                                     -- this category is switched off
  end if;
  v_push := case when coalesce(v_prefs.push_enabled, false) then 'pending' else 'skipped' end;

  if p_group_title is null then
    insert into public.notifications(recipient_id, actor_id, category, kind, title, body, url, entity_type, entity_id, dedupe_key, push_state)
    values (p_recipient, p_actor, p_category, p_kind, p_title, p_body, p_url, p_entity_type, p_entity_id, p_dedupe_key, v_push)
    on conflict (recipient_id, dedupe_key) do nothing
    returning id into v_id;
  else
    insert into public.notifications as n(recipient_id, actor_id, category, kind, title, body, url, entity_type, entity_id, dedupe_key, push_state)
    values (p_recipient, p_actor, p_category, p_kind, p_title, p_body, p_url, p_entity_type, p_entity_id, p_dedupe_key, v_push)
    on conflict (recipient_id, dedupe_key) do update
      set group_count = n.group_count + 1,
          title       = replace(p_group_title, '{n}', (n.group_count + 1)::text),
          entity_id   = excluded.entity_id,
          read_at     = null                                          -- unread again with the new count
    returning id into v_id;                                           -- push_state is left as it was
  end if;
  return v_id;
end $$;

-- the person who is acting, if this is a signed-in request from the app (null otherwise:
-- direct database work, restores, service_role, anon)
create or replace function public.notify_actor()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  if public.ours_api_role() is distinct from 'authenticated' then return null; end if;
  v := auth.uid();
  if v is null or not exists (select 1 from public.profiles where id = v) then return null; end if;
  return v;
end $$;

create or replace function public.notify_actor_name(p_actor uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(btrim(left(display_name, 30)), '') from public.profiles where id = p_actor), 'Your partner');
$$;

-- ---------------------------------------------------------------- 4 · the four events
-- Each trigger function catches every error after its first cheap checks: a problem creating a
-- notification is logged as a WARNING and never stops the action itself (opening a letter,
-- completing an adventure…). The only statements outside that safety net compare columns of
-- the row being saved, which can't fail.
--   · The WARNING goes to the Postgres log (Supabase: Logs → Postgres). It holds only the event
--     name, the row's id, the SQLSTATE and the first 200 characters of the error message — never
--     the row's contents (no letter text, caption, title or push keys).
--   · lock_timeout = 2s (only while the function runs): if the notifications table or a grouped
--     notification row is locked for longer, the notification is skipped (logged) instead of
--     making the user's action wait.
--   · Not caught, by PostgreSQL design: a cancelled statement (statement_timeout, user cancel),
--     an assertion failure, and fatal errors (out of memory, lost connection). Those abort the
--     whole action anyway, notification or not.

-- letters: the recipient opens a to_partner letter that is really readable
create or replace function public.notify_on_letter_opened()
returns trigger language plpgsql security definer set search_path = '' set lock_timeout = '2s' as $$
declare v_actor uuid; l record;
begin
  if tg_op = 'UPDATE' and old.opened_at is not null then return null; end if;   -- only the first opening
  -- No age test on opened_at: it comes from the device clock. The event is the transition itself
  -- (a new mark that is opened, or a mark going from not opened to opened); the app never re-inserts
  -- old marks, and direct database restores never notify (notify_actor requires a signed-in request).
  begin
    v_actor := public.notify_actor();
    if v_actor is null or v_actor <> new.user_id then return null; end if;
    select id, author_id into l from public.future_letters
     where id = new.letter_id and kind = 'to_partner' and status = 'sealed'
       and recipient_id = new.user_id and author_id <> new.user_id and unlock_at <= now();
    if not found then return null; end if;                                         -- not a letter that can be read yet
    perform public.notify(l.author_id, v_actor, 'letters', 'letter_opened',
      public.notify_actor_name(v_actor) || ' opened your letter', null,
      '/future/letters/' || l.id, 'future_letter', l.id, 'letter_opened:' || l.id, null);
  exception when others then
    raise warning 'OURS notification not created (event=letter_opened, row=%, sqlstate=%): %', new.letter_id, sqlstate, left(sqlerrm, 200);
  end;
  return null;
end $$;
create trigger notify_letter_opened after insert or update of opened_at on public.future_letter_marks
  for each row when (new.opened_at is not null) execute function public.notify_on_letter_opened();

-- adventures: a SHARED adventure becomes completed (status "completed" or ticked in the old way)
create or replace function public.notify_on_adventure_completed()
returns trigger language plpgsql security definer set search_path = '' set lock_timeout = '2s' as $$
declare v_actor uuid; r record;
begin
  if tg_op = 'UPDATE' and old.done is true then return null; end if;              -- it was already completed
  if tg_op = 'INSERT' and coalesce(new.done_at, new.created_at) < now() - interval '1 hour' then return null; end if;
  begin
    v_actor := public.notify_actor();
    if v_actor is null then return null; end if;
    for r in select id from public.profiles where id <> v_actor loop
      perform public.notify(r.id, v_actor, 'adventures', 'adventure_completed',
        'Our Adventures', public.notify_actor_name(v_actor) || ' completed a shared adventure.',
        '/future/experiences/' || new.id, 'bucket_list_item', new.id, 'adventure_completed:' || new.id, null);
    end loop;
  exception when others then
    raise warning 'OURS notification not created (event=adventure_completed, row=%, sqlstate=%): %', new.id, sqlstate, left(sqlerrm, 200);
  end;
  return null;
end $$;
create trigger notify_adventure_completed after insert or update of done, status on public.bucket_list_items
  for each row when (new.done is true and new.owner = 'shared') execute function public.notify_on_adventure_completed();

-- memories: SHARED memories, grouped per person in 30-minute windows
create or replace function public.notify_on_memory_added()
returns trigger language plpgsql security definer set search_path = '' set lock_timeout = '2s' as $$
declare v_actor uuid; v_name text; v_window text; r record;
begin
  -- A NEW memory gets created_at from the column DEFAULT now() (the app no longer sends it): that is
  -- exactly this transaction's now(), so it always passes. "Undo" re-inserts the original row with its
  -- original created_at, which is skipped when older than 1 hour. Older versions of the app still send
  -- the device time: they get the same rule, but never silently (WARNING: id and timestamp only).
  if new.created_at < now() - interval '1 hour' then
    -- the WARNING only for a signed-in request from the app (where a notification could have been
    -- created); restores and admin work in the database (notify_actor() is null) exit quietly
    begin
      if public.notify_actor() is not null then
        raise warning 'OURS notification not created (event=memories_added, row=%, reason=created_at % is more than 1 hour old: treated as a restored row)',
          new.id, new.created_at;
      end if;
    exception when others then
      raise warning 'OURS notification not created (event=memories_added, row=%, sqlstate=%): %', new.id, sqlstate, left(sqlerrm, 200);
    end;
    return null;
  end if;
  begin
    v_actor := public.notify_actor();
    if v_actor is null then return null; end if;
    v_name := public.notify_actor_name(v_actor);
    v_window := to_char(date_bin('30 minutes', now(), timestamptz '2000-01-01 00:00:00+00') at time zone 'UTC', 'YYYYMMDD"T"HH24MI');
    for r in select id from public.profiles where id <> v_actor loop
      perform public.notify(r.id, v_actor, 'memories', 'memories_added',
        v_name || ' added a memory', null, '/memories', 'memory', new.id,
        'memories_added:' || v_actor || ':' || v_window, v_name || ' added {n} memories');
    end loop;
  exception when others then
    raise warning 'OURS notification not created (event=memories_added, row=%, sqlstate=%): %', new.id, sqlstate, left(sqlerrm, 200);
  end;
  return null;
end $$;
create trigger notify_memory_added after insert on public.memories
  for each row when (new.scope = 'shared') execute function public.notify_on_memory_added();

-- monthly reset: the SHARED reset of a month is completed (only the first time)
create or replace function public.notify_on_monthly_reset_completed()
returns trigger language plpgsql security definer set search_path = '' set lock_timeout = '2s' as $$
declare v_actor uuid; v_month text; r record;
begin
  if tg_op = 'UPDATE' and old.closed_at is not null then return null; end if;      -- already completed
  -- No age test on closed_at: it comes from the device clock. The event is the transition to completed
  -- (a reset created completed, or one going from open to completed); the app never re-inserts old
  -- resets, and direct database restores never notify.
  begin
    v_actor := public.notify_actor();
    if v_actor is null then return null; end if;
    v_month := to_char(to_date(new.month || '-01', 'YYYY-MM-DD'), 'FMMonth YYYY');
    for r in select id from public.profiles where id <> v_actor loop
      perform public.notify(r.id, v_actor, 'monthly_reset', 'monthly_reset_completed',
        public.notify_actor_name(v_actor) || ' completed the Monthly Reset', v_month,
        '/monthly-reset', 'monthly_reflection', new.id, 'monthly_reset_completed:' || new.month, null);
    end loop;
  exception when others then
    raise warning 'OURS notification not created (event=monthly_reset_completed, row=%, sqlstate=%): %', new.id, sqlstate, left(sqlerrm, 200);
  end;
  return null;
end $$;
create trigger notify_monthly_reset_completed after insert or update of closed_at on public.monthly_reflections
  for each row when (new.scope = 'shared' and new.closed_at is not null) execute function public.notify_on_monthly_reset_completed();

-- ---------------------------------------------------------------- 5 · functions the app calls
-- SECURITY INVOKER: they run as the signed-in person, so row-level security (own rows only) and
-- the column grant (read_at only) decide what they can touch — they can't reach the other
-- person's rows. They deliberately add no condition of their own: RLS is the single gate.
create or replace function public.notification_mark_read(p_id uuid)
returns boolean language sql security invoker set search_path = '' as $$
  with u as (update public.notifications set read_at = now()
              where id = p_id and read_at is null returning 1)
  select exists (select 1 from u);
$$;

create or replace function public.notification_mark_all_read()
returns integer language sql security invoker set search_path = '' as $$
  with u as (update public.notifications set read_at = now()
              where read_at is null returning 1)
  select count(*)::int from u;
$$;

-- push_subscribe is SECURITY DEFINER for one reason: a browser's push endpoint belongs to the
-- device, so if the other person signs in on the same device, the subscription must move to
-- whoever is signed in now. With plain RLS that row would be invisible and the insert would fail.
-- It only ever writes rows for auth.uid(), and only for members signed in through the app.
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text,
                                                 p_device_label text default null, p_user_agent text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_me uuid := public.notify_actor(); v_id uuid;
begin
  if v_me is null then raise exception 'Only a signed-in member can register a device' using errcode = '42501'; end if;
  insert into public.push_subscriptions(user_id, endpoint, p256dh, auth, device_label, user_agent)
  values (v_me, p_endpoint, p_p256dh, p_auth, nullif(btrim(p_device_label), ''), left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = v_me, p256dh = excluded.p256dh, auth = excluded.auth,
        device_label = excluded.device_label, user_agent = excluded.user_agent,
        failures = 0, disabled_at = null
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.push_unsubscribe(p_endpoint text)
returns boolean language sql security invoker set search_path = '' as $$
  with d as (delete from public.push_subscriptions where endpoint = p_endpoint returning 1)   -- RLS: own rows only
  select exists (select 1 from d);
$$;

-- EXECUTE: nothing of 014 for PUBLIC or anon. notify() and the helpers/trigger functions: not
-- for authenticated either (triggers still run them: Postgres doesn't check EXECUTE for a trigger).
do $$
declare f text;
begin
  foreach f in array array[
    'public.notify(uuid,uuid,text,text,text,text,text,text,uuid,text,text)',
    'public.notify_actor()', 'public.notify_actor_name(uuid)', 'public.notification_prefs_check()',
    'public.notify_on_letter_opened()', 'public.notify_on_adventure_completed()',
    'public.notify_on_memory_added()', 'public.notify_on_monthly_reset_completed()',
    'public.notification_mark_read(uuid)', 'public.notification_mark_all_read()',
    'public.push_subscribe(text,text,text,text,text)', 'public.push_unsubscribe(text)']
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
grant execute on function public.notification_mark_read(uuid), public.notification_mark_all_read(),
                          public.push_subscribe(text,text,text,text,text), public.push_unsubscribe(text) to authenticated;

-- ---------------------------------------------------------------- 6 · realtime and defaults
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  else
    raise notice 'No supabase_realtime publication here: notifications are not sent live (fine for a test database).';
  end if;
end $$;

insert into public.notification_prefs(user_id) select id from public.profiles on conflict (user_id) do nothing;

commit;
