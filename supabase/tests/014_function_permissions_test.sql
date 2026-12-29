-- Function-permission regression for 013 + 014. LOCAL test database only — never production.
-- It changes nothing in the database (it only creates temporary tables). It checks SEPARATELY:
--   (1) the 31 functions that existed before 014 = 28 that existed before 013 (013's snapshot,
--       24 SECURITY DEFINER + 4 INVOKER) + 3 that 013 created (profiles_guard and activity_log_stamp,
--       SECURITY DEFINER; ours_api_role, INVOKER). Of these, 26 are SECURITY DEFINER. The 28 must
--       have EXACTLY the permissions 013 left (013's own record: ours_admin.acl_snapshot.acl_after);
--       the 3 from 013 exactly OWNER + authenticated + service_role;
--   (2) 014's 7 private SECURITY DEFINER functions: only the owner and service_role may execute them;
--   (3) 014's 4 app functions (push_subscribe is SECURITY DEFINER but callable by authenticated) and
--       notification_prefs_check(), an INVOKER trigger helper whose EXECUTE is restricted too;
--   (4) owners: the 8 new SECURITY DEFINER functions and the 3 new tables belong to postgres, and
--       postgres has BYPASSRLS or SUPERUSER;
--   (5) nothing is unclassified: every function in "public" belongs to exactly one group.
-- Prints PASS/FAIL per check, then "failures | total".
\set ON_ERROR_STOP on
\set QUIET on
create temp table r(name text, ok boolean);

-- the effective ACL of a function as a sorted set of "grantee:privilege" (owner shown as OWNER)
create or replace function pg_temp.acl_set(f regprocedure) returns text[] language sql stable as $$
  select coalesce(array_agg(g order by g), '{}') from (
    select case when a.grantee = 0 then 'PUBLIC' when a.grantee = p.proowner then 'OWNER' else a.grantee::regrole::text end
           || ':' || a.privilege_type as g
      from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.oid = f) x $$;
create or replace function pg_temp.acl_set_of(acl aclitem[], owner oid) returns text[] language sql stable as $$
  select coalesce(array_agg(g order by g), '{}') from (
    select case when a.grantee = 0 then 'PUBLIC' when a.grantee = owner then 'OWNER' else a.grantee::regrole::text end
           || ':' || a.privilege_type as g from aclexplode(acl) a) x $$;

create temp table original_fn as
  select to_regprocedure(object) as f, object, acl_after from ours_admin.acl_snapshot where kind = 'function';
create temp table created_by_013(f regprocedure);
insert into created_by_013 values ('public.ours_api_role()'), ('public.profiles_guard()'), ('public.activity_log_stamp()');
create temp table private_014(f regprocedure);
insert into private_014 values ('public.notify(uuid,uuid,text,text,text,text,text,text,uuid,text,text)'), ('public.notify_actor()'),
  ('public.notify_actor_name(uuid)'), ('public.notify_on_letter_opened()'), ('public.notify_on_adventure_completed()'),
  ('public.notify_on_memory_added()'), ('public.notify_on_monthly_reset_completed()');
create temp table app_014(f regprocedure);
insert into app_014 values ('public.notification_mark_read(uuid)'), ('public.notification_mark_all_read()'),
  ('public.push_subscribe(text,text,text,text,text)'), ('public.push_unsubscribe(text)');

-- ---------------------------------------------------------------- (1) original functions
insert into r select 'O01 013''s snapshot still lists the 28 functions that existed before 013, and all still exist',
  (select count(*) = 28 and bool_and(f is not null) from original_fn);
insert into r select 'O02 there are exactly 26 original SECURITY DEFINER functions (24 from 001–012 + 2 from 013)',
  (select count(*) from original_fn o join pg_proc p on p.oid = o.f where p.prosecdef) = 24
  and (select count(*) from created_by_013 c join pg_proc p on p.oid = c.f where p.prosecdef) = 2;
insert into r select 'O03 each of the 28 functions that existed before 013 has EXACTLY the permissions 013 left (' ||
  coalesce((select string_agg(o.object, ', ') from original_fn o join pg_proc p on p.oid = o.f
             where pg_temp.acl_set(o.f) <> pg_temp.acl_set_of(o.acl_after, p.proowner)), 'none differ') || ')',
  not exists (select 1 from original_fn o join pg_proc p on p.oid = o.f where pg_temp.acl_set(o.f) <> pg_temp.acl_set_of(o.acl_after, p.proowner));
insert into r select 'O04 every original SECURITY DEFINER function: authenticated and service_role yes, anon and PUBLIC no',
  (select bool_and(has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute')
                   and not has_function_privilege('anon', p.oid, 'execute') and not ('PUBLIC:EXECUTE' = any(pg_temp.acl_set(p.oid::regprocedure))))
     from pg_proc p where p.prosecdef and (p.oid in (select f from original_fn) or p.oid in (select f from created_by_013)));
insert into r select 'O05 the 3 functions 013 created have exactly OWNER, authenticated and service_role',
  (select bool_and(pg_temp.acl_set(f) = '{OWNER:EXECUTE,authenticated:EXECUTE,service_role:EXECUTE}') from created_by_013);

-- ---------------------------------------------------------------- (2) 014 private internal functions
insert into r select 'P01 the 7 private 014 functions exist and are SECURITY DEFINER',
  (select count(*) = 7 and bool_and(p.prosecdef) from private_014 x join pg_proc p on p.oid = x.f);
insert into r select 'P02 …executable ONLY by the owner and service_role (not authenticated, anon or PUBLIC)',
  (select bool_and(pg_temp.acl_set(f) = '{OWNER:EXECUTE,service_role:EXECUTE}') from private_014);
insert into r select 'P03 …and has_function_privilege agrees for authenticated, anon and service_role',
  (select bool_and(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
                   and has_function_privilege('service_role', f, 'execute')) from private_014);
insert into r select 'P04 these 7 are exactly the SECURITY DEFINER functions authenticated can''t execute',
  (select array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef
     and not has_function_privilege('authenticated', p.oid, 'execute'))
  = (select array_agg(f::text order by f::text) from private_014);

-- ---------------------------------------------------------------- (3) 014 app functions and trigger helper
insert into r select 'A01 the 4 app functions: exactly OWNER, authenticated and service_role',
  (select count(*) = 4 and bool_and(pg_temp.acl_set(f) = '{OWNER:EXECUTE,authenticated:EXECUTE,service_role:EXECUTE}') from app_014);
insert into r select 'A02 only push_subscribe of them is SECURITY DEFINER',
  (select array_agg(p.proname::text) from app_014 x join pg_proc p on p.oid = x.f where p.prosecdef) = '{push_subscribe}';
insert into r select 'A03 notification_prefs_check(): exactly OWNER and service_role, SECURITY INVOKER',
  pg_temp.acl_set('public.notification_prefs_check()') = '{OWNER:EXECUTE,service_role:EXECUTE}'
  and not (select prosecdef from pg_proc where oid = 'public.notification_prefs_check()'::regprocedure);
insert into r select 'A04 every 014 function has an empty, fixed search_path',
  (select bool_and(coalesce(p.proconfig, '{}') @> array['search_path=""']) from pg_proc p
    where p.oid in (select f from private_014 union all select f from app_014) or p.oid = 'public.notification_prefs_check()'::regprocedure);

-- ---------------------------------------------------------------- (4) owners
create temp table owned(kind text, object text, owner text);
insert into owned select 'function', 'public.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')', pg_get_userbyid(p.proowner)
  from (select f from private_014 union all select 'public.push_subscribe(text,text,text,text,text)'::regprocedure) x join pg_proc p on p.oid = x.f;
insert into owned select 'table', t, (select pg_get_userbyid(relowner) from pg_class where oid = to_regclass(t))
  from unnest(array['public.notifications','public.notification_prefs','public.push_subscriptions']) t;
insert into r select 'W01 the 8 new SECURITY DEFINER functions are owned by postgres (' ||
  coalesce((select string_agg(object || ': expected owner postgres, found ' || coalesce(owner, 'nothing'), '; ') from owned where kind = 'function' and owner is distinct from 'postgres'), 'all 8 correct') || ')',
  (select count(*) = 8 and bool_and(owner = 'postgres') from owned where kind = 'function');
insert into r select 'W02 the 3 new tables are owned by postgres (' ||
  coalesce((select string_agg(object || ': expected owner postgres, found ' || coalesce(owner, 'nothing'), '; ') from owned where kind = 'table' and owner is distinct from 'postgres'), 'all 3 correct') || ')',
  (select count(*) = 3 and bool_and(owner = 'postgres') from owned where kind = 'table');
insert into r select 'W03 the role postgres has BYPASSRLS or SUPERUSER (found: ' ||
  coalesce((select 'bypassrls=' || rolbypassrls || ', superuser=' || rolsuper from pg_roles where rolname = 'postgres'), 'role missing') || ')',
  coalesce((select rolbypassrls or rolsuper from pg_roles where rolname = 'postgres'), false);

-- ---------------------------------------------------------------- service_role on the 014 tables
insert into r select 'S01 service_role has exactly SELECT, INSERT, UPDATE, DELETE on the 3 tables (no TRUNCATE, REFERENCES, TRIGGER)',
  (select bool_and(has_table_privilege('service_role', t, 'select,insert,update,delete') is true
                   and not has_table_privilege('service_role', t, 'truncate') and not has_table_privilege('service_role', t, 'references')
                   and not has_table_privilege('service_role', t, 'trigger'))
     from unnest(array['public.notifications','public.notification_prefs','public.push_subscriptions']) t);

-- ---------------------------------------------------------------- (5) nothing unclassified
insert into r select 'U01 every function in public belongs to exactly one group (28 before 013 + 3 by 013 + 7 private + 4 app + 1 helper = 43): unclassified = ' ||
  coalesce((select string_agg(p.oid::regprocedure::text, ', ') from pg_proc p where p.pronamespace = 'public'::regnamespace
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
     and p.oid not in (select f from original_fn union all select f from created_by_013 union all select f from private_014
                       union all select f from app_014 union all select 'public.notification_prefs_check()'::regprocedure)), 'none'),
  (select count(*) = 43 from pg_proc p where p.pronamespace = 'public'::regnamespace
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e'));

select case when ok then 'PASS' else 'FAIL' end as result, name from r order by ok nulls first, name;
select count(*) filter (where ok is not true) as failures, count(*) as total from r;
