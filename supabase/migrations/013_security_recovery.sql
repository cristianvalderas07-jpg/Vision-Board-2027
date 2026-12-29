-- =====================================================================================
-- 013 — OURS 2.0 · Phase 0.5: Security & Data Recovery            (version 3, 25 Dec 2026)
-- PROPOSAL — tested only on a local test database. Do NOT run it until it is approved and:
--   1) ours_schema_check.sql shows 001–012 as APPLIED,
--   2) a fresh full pg_dump backup exists (see BACKUP_AND_RESTORE.md),
--   3) this pre-flight query returns no rows:
--        select theme, count(*) from public.profiles group by theme having count(*) > 1;
--
-- What it changes (no row of your data is inserted, changed or deleted):
--   A-01  profiles: through the API (the app, or an Edge Function) nobody can change a profile's
--         id, e-mail, colour (theme) or created_at; each colour belongs to one profile; the
--         signed-in user may only update display_name, appearance, sound_enabled, sound_volume
--         (and updated_at). service_role (Spotify Edge Function) keeps its access.
--   A-06  every SECURITY DEFINER function of ours: not callable by anon / PUBLIC; callable by
--         authenticated and service_role.
--   A-16  activity_log: a signed-in user is always recorded as the author (and the time is the
--         server's); anonymous API requests can't write it; nobody can change the author or time
--         through the API, or edit the other person's entries.
--   Rollback support: before changing anything it saves the CURRENT permissions of every
--   function in "public" and of the profiles table/columns in ours_admin.acl_snapshot
--   (a schema the API can't reach), so 013_rollback.sql can restore them exactly.
--
-- Version 2 removes the "restore mode" of version 1 (Future Letters no longer need special
-- handling on restore — see BACKUP_AND_RESTORE.md) and does not touch any 012 function.
-- No RLS policy is created, changed or removed. Safe to run twice.
-- =====================================================================================
begin;

-- ---------------------------------------------------------------- 0 · snapshot for exact rollback
create schema if not exists ours_admin;
revoke all on schema ours_admin from public;
create table if not exists ours_admin.acl_snapshot (
  kind      text not null,                 -- 'function' | 'table' | 'column' | 'index'
  object    text not null,                 -- regprocedure text, table name, table.column, index name
  acl       aclitem[],                     -- effective ACL before 013 (null = none for columns)
  existed   boolean not null default true, -- for 'index': did it exist before 013?
  acl_after aclitem[],                     -- the ACL 013 left (so a rollback can tell if anything changed later)
  info      text,                          -- for kind 'meta': how many rows the snapshot must hold
  taken_at  timestamptz not null default now(),
  primary key (kind, object)
);
revoke all on ours_admin.acl_snapshot from public;

-- only the FIRST run of 013 takes the snapshot (a second run must not overwrite it)
insert into ours_admin.acl_snapshot (kind, object, acl)
select 'function', p.oid::regprocedure::text, coalesce(p.proacl, acldefault('f', p.proowner))
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proname not in ('ours_api_role', 'profiles_guard', 'activity_log_stamp')  -- created by 013
   and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass
                                                 and d.objid = p.oid and d.deptype = 'e')
on conflict do nothing;
insert into ours_admin.acl_snapshot (kind, object, acl)
select 'table', 'public.profiles', coalesce(c.relacl, acldefault('r', c.relowner))
  from pg_class c where c.oid = 'public.profiles'::regclass
on conflict do nothing;
insert into ours_admin.acl_snapshot (kind, object, acl)
select 'column', 'public.profiles.' || a.attname, a.attacl
  from pg_attribute a where a.attrelid = 'public.profiles'::regclass and a.attnum > 0 and not a.attisdropped
on conflict do nothing;
insert into ours_admin.acl_snapshot (kind, object, acl, existed)
select 'index', 'public.profiles_theme_key', null, to_regclass('public.profiles_theme_key') is not null
on conflict do nothing;
insert into ours_admin.acl_snapshot (kind, object, info)
select 'meta', 'counts', format('functions=%s;columns=%s',
         (select count(*) from ours_admin.acl_snapshot where kind = 'function'),
         (select count(*) from ours_admin.acl_snapshot where kind = 'column'))
on conflict do nothing;

-- ---------------------------------------------------------------- helper: who is asking?
-- NULL  = a direct database connection (SQL Editor, psql, pg_dump/pg_restore, migrations)
-- 'anon' | 'authenticated' | 'service_role' = a request that came through the API (PostgREST
--   connects as "authenticator" and puts the verified JWT in request.jwt.claims). A client can't
--   set these values itself.
create or replace function public.ours_api_role()
returns text language sql stable set search_path = public as $$
  select case
    when session_user = 'authenticator'
      or coalesce(current_setting('request.jwt.claims', true), '') <> ''
      or coalesce(current_setting('request.jwt.claim.sub', true), '') <> ''
    then coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
                  nullif(current_setting('request.jwt.claim.role', true), ''),
                  case when auth.uid() is not null then 'authenticated' end,
                  'anon')
  end;
$$;

-- ---------------------------------------------------------------- A-01 · profiles
do $$
begin
  if exists (select 1 from public.profiles group by theme having count(*) > 1) then
    raise exception 'Two profiles share the same colour. Nothing was changed — stop and report it.';
  end if;
end $$;

create unique index if not exists profiles_theme_key on public.profiles(theme);

create or replace function public.profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Through the API (any role, service_role included) a profile's identity is fixed.
  -- A direct database connection (an administrator doing a recovery) may still change it.
  -- All four columns are NOT NULL; IS DISTINCT FROM is used anyway so a NULL can never slip by.
  if public.ours_api_role() is not null then
    if new.id         is distinct from old.id
    or new.email      is distinct from old.email
    or new.theme      is distinct from old.theme
    or new.created_at is distinct from old.created_at then
      raise exception 'The colour, e-mail, id and creation date of a profile can''t be changed from the app';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

-- second layer: the signed-in user may only write the columns the app actually edits
revoke update on public.profiles from authenticated, anon;
grant update (display_name, appearance, sound_enabled, sound_volume, updated_at)
  on public.profiles to authenticated;

-- ---------------------------------------------------------------- A-16 · activity log
create or replace function public.activity_log_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
declare r text := public.ours_api_role();
begin
  if tg_op = 'INSERT' then
    if r = 'authenticated' then
      if auth.uid() is null then raise exception 'A signed-in request without a user can''t write activity'; end if;
      new.actor_id   := auth.uid();      -- always the person who is signed in
      new.created_at := now();           -- and the server's time
    elsif r = 'service_role' then
      -- a trusted server task may write on behalf of a member, but only a real member (or nobody)
      if new.actor_id is not null and not exists (select 1 from public.profiles where id = new.actor_id) then
        raise exception 'Unknown author for an activity entry';
      end if;
    elsif r is not null then             -- anon, or any other API role
      raise exception 'Sign in to record activity';
    end if;                              -- r is null: direct database connection (admin/recovery)
  else
    if r is not null then
      if new.actor_id is distinct from old.actor_id or new.created_at is distinct from old.created_at then
        raise exception 'The author and time of an activity entry can''t be changed';
      end if;
      if r <> 'service_role' and old.actor_id is distinct from auth.uid() then
        raise exception 'You can only edit your own activity entries';
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists activity_log_stamp on public.activity_log;
create trigger activity_log_stamp before insert or update on public.activity_log
  for each row execute function public.activity_log_stamp();

-- ---------------------------------------------------------------- A-06 · who may call functions
-- Every SECURITY DEFINER function of ours in "public" (extension functions are skipped), plus the
-- new helper: not callable by anon / PUBLIC; callable by authenticated and service_role.
-- Trigger functions keep working: Postgres does not check EXECUTE when a trigger fires.
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and (p.prosecdef or p.proname = 'ours_api_role')
       and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass
                                                     and d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

-- ---------------------------------------------------------------- record the state 013 leaves
update ours_admin.acl_snapshot s set acl_after = coalesce(p.proacl, acldefault('f', p.proowner))
  from pg_proc p where s.kind = 'function' and p.oid = to_regprocedure(s.object);
update ours_admin.acl_snapshot s set acl_after = coalesce(c.relacl, acldefault('r', c.relowner))
  from pg_class c where s.kind = 'table' and c.oid = 'public.profiles'::regclass;
update ours_admin.acl_snapshot s set acl_after = a.attacl
  from pg_attribute a where s.kind = 'column' and a.attrelid = 'public.profiles'::regclass
   and s.object = 'public.profiles.' || a.attname;

commit;
