-- Privacy, permission and event checks for migration 014 (notifications). LOCAL test database
-- only — never production. Needs 001–014 applied. Simulates Cristian, Paige, a signed-in
-- stranger, an anonymous visitor, service_role and direct database work (restores).
-- Prints one PASS/FAIL line per check, then "failures | total".
\set ON_ERROR_STOP on
\set QUIET on
\set C '00000000-0000-0000-0000-00000000000c'
\set P '00000000-0000-0000-0000-00000000000a'
\set X '00000000-0000-0000-0000-0000000000ff'
\set L2 '14000000-0000-0000-0000-000000000002'
\set L3 '14000000-0000-0000-0000-000000000003'
\set L5 '14000000-0000-0000-0000-000000000005'
\set L6 '14000000-0000-0000-0000-000000000006'
\set A1 '24000000-0000-0000-0000-000000000001'
\set A2 '24000000-0000-0000-0000-000000000002'
\set A3 '24000000-0000-0000-0000-000000000003'
\set A4 '24000000-0000-0000-0000-000000000004'
\set A5 '24000000-0000-0000-0000-000000000005'
\set A6 '24000000-0000-0000-0000-000000000006'
\set EP 'https://fcm.googleapis.com/fcm/send/test-device-1'
\set K1 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM'
\set K2 'tBHItJI5svbpez7KI4CCXg'

insert into public.allowed_members(email, display_name, theme) values ('c@test.local','Cristian','blue'),('p@test.local','Paige','green') on conflict do nothing;
insert into auth.users(id, email) values (:'C','c@test.local'),(:'P','p@test.local') on conflict do nothing;
insert into public.profiles(id, email, display_name, theme) values (:'C','c@test.local','Cristian','blue'),(:'P','p@test.local','Paige','green') on conflict do nothing;

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', false);
  perform set_config('request.jwt.claim.sub', uid, false);
end $$;
create or replace function pg_temp.as_nobody() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('request.jwt.claims', '', false);
end $$;
create temp table results(name text, ok boolean);
grant all on results to authenticated, anon, service_role;
create or replace function pg_temp.fails(sql text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then return true; end;
  return false;
end $$;
create or replace function pg_temp.touched(sql text) returns int language plpgsql as $$
declare n int;
begin
  begin execute sql; get diagnostics n = row_count; exception when others then return -1; end;
  return n;
end $$;
create or replace function pg_temp.time_passes(l uuid) returns void language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.future_letters set unlock_at = now() - interval '1 minute' where id = l;
  set local session_replication_role = origin;
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;
-- superuser view of the inbox (bypasses RLS) for checking the results
create or replace function pg_temp.inbox(who uuid, cat text default null) returns bigint language sql security definer as $$
  select count(*) from public.notifications where recipient_id = who and (cat is null or category = cat) $$;
grant execute on function pg_temp.inbox(uuid, text) to authenticated, anon, service_role;

-- ================================================================ A · catalog: permissions as designed
insert into results select 'A01 anon has no privilege at all on the three new tables',
  not (has_table_privilege('anon','public.notifications','select,insert,update,delete,truncate,references,trigger')
    or has_table_privilege('anon','public.notification_prefs','select,insert,update,delete,truncate,references,trigger')
    or has_table_privilege('anon','public.push_subscriptions','select,insert,update,delete,truncate,references,trigger'));
insert into results select 'A02 signed-in users can read notifications but not insert, delete or truncate them',
  has_table_privilege('authenticated','public.notifications','select')
  and not has_table_privilege('authenticated','public.notifications','insert,delete,truncate,references,trigger');
insert into results select 'A03 on notifications the only column a signed-in user may update is read_at',
  (select array_agg(attname::text order by attname) = '{read_at}' from pg_attribute
    where attrelid = 'public.notifications'::regclass and attnum > 0 and not attisdropped
      and has_column_privilege('authenticated', 'public.notifications', attname, 'update'));
insert into results select 'A04 prefs: user_id, id and timestamps can''t be updated through the API',
  not has_column_privilege('authenticated','public.notification_prefs','user_id','update')
  and not has_column_privilege('authenticated','public.notification_prefs','id','update')
  and not has_column_privilege('authenticated','public.notification_prefs','created_at','update')
  and not has_column_privilege('authenticated','public.notification_prefs','updated_at','update')
  and not has_table_privilege('authenticated','public.notification_prefs','delete');
insert into results select 'A05 push_subscriptions: signed-in users may only read and delete (adding goes through push_subscribe)',
  has_table_privilege('authenticated','public.push_subscriptions','select,delete')
  and not has_table_privilege('authenticated','public.push_subscriptions','insert')
  and not has_any_column_privilege('authenticated','public.push_subscriptions','update');
insert into results select 'A06 notify() is not executable by anon, authenticated or PUBLIC',
  not has_function_privilege('anon','public.notify(uuid,uuid,text,text,text,text,text,text,uuid,text,text)','execute')
  and not has_function_privilege('authenticated','public.notify(uuid,uuid,text,text,text,text,text,text,uuid,text,text)','execute')
  and not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                   where p.oid = 'public.notify(uuid,uuid,text,text,text,text,text,text,uuid,text,text)'::regprocedure and a.grantee = 0);
insert into results select 'A07 no 014 function is executable by PUBLIC or anon',
  not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
               and (p.proname like 'notif%' or p.proname like 'push_%')
               and (has_function_privilege('anon', p.oid, 'execute')
                    or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)));
insert into results select 'A08 authenticated may execute exactly the four app functions of 014',
  (select array_agg(p.proname::text order by p.proname) from pg_proc p where p.pronamespace = 'public'::regnamespace
     and (p.proname like 'notif%' or p.proname like 'push_%') and has_function_privilege('authenticated', p.oid, 'execute'))
  = '{notification_mark_all_read,notification_mark_read,push_subscribe,push_unsubscribe}';
insert into results select 'A09 every 014 function has a fixed, empty search_path',
  (select bool_and(coalesce(proconfig, '{}') @> array['search_path=""']) from pg_proc p where p.pronamespace = 'public'::regnamespace
     and (p.proname like 'notif%' or p.proname like 'push_%'));
insert into results select 'A10 SECURITY DEFINER only where needed (notify, helpers, 4 triggers, push_subscribe)',
  (select array_agg(p.proname::text order by p.proname) from pg_proc p where p.pronamespace = 'public'::regnamespace
     and (p.proname like 'notif%' or p.proname like 'push_%') and p.prosecdef)
  = '{notify,notify_actor,notify_actor_name,notify_on_adventure_completed,notify_on_letter_opened,notify_on_memory_added,notify_on_monthly_reset_completed,push_subscribe}';
insert into results select 'A11 row-level security is on for the three new tables',
  (select bool_and(relrowsecurity) and count(*) = 3 from pg_class where oid in ('public.notifications'::regclass,'public.notification_prefs'::regclass,'public.push_subscriptions'::regclass));
insert into results select 'A12 notifications are in Realtime; push_subscriptions and prefs are not',
  exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications')
  and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('push_subscriptions','notification_prefs'));
insert into results select 'A13 the 013 permission snapshot and guards are untouched',
  (select count(*) = 42 from ours_admin.acl_snapshot)
  and exists (select 1 from pg_trigger where tgname = 'profiles_guard') and exists (select 1 from pg_trigger where tgname = 'activity_log_stamp')
  and not has_schema_privilege('authenticated','ours_admin','usage');
insert into results select 'A14 no existing RLS policy was changed: 014 created exactly 7 policies, all on its own tables',
  (select count(*) = 7 from pg_policies where tablename in ('notifications','notification_prefs','push_subscriptions'));
insert into results select 'A15 the four event triggers are AFTER triggers (they can''t change the saved row)',
  (select count(*) = 4 and bool_and((tgtype & 2) = 0) from pg_trigger where tgname in ('notify_letter_opened','notify_adventure_completed','notify_memory_added','notify_monthly_reset_completed'));

-- ================================================================ B · notify() checks its input (superuser)
select pg_temp.as_nobody();
insert into results select 'B01 unknown category rejected', pg_temp.fails($$select public.notify('00000000-0000-0000-0000-00000000000c', null, 'spam', 'x_y', 'Hi', null, '/', null, null, 'k1')$$);
insert into results select 'B02 an external URL is rejected', pg_temp.fails($$select public.notify('00000000-0000-0000-0000-00000000000c', null, 'letters', 'x_y', 'Hi', null, 'https://evil.example', null, null, 'k2')$$);
insert into results select 'B03 a protocol-relative URL (//host) is rejected', pg_temp.fails($$select public.notify('00000000-0000-0000-0000-00000000000c', null, 'letters', 'x_y', 'Hi', null, '//evil.example/x', null, null, 'k3')$$);
insert into results select 'B04 an empty or too long title is rejected', pg_temp.fails($$select public.notify('00000000-0000-0000-0000-00000000000c', null, 'letters', 'x_y', '  ', null, '/', null, null, 'k4')$$)
  and pg_temp.fails($$select public.notify('00000000-0000-0000-0000-00000000000c', null, 'letters', 'x_y', repeat('a', 81), null, '/', null, null, 'k4')$$);
insert into results select 'B05 a recipient who is not a member is rejected', pg_temp.fails($$select public.notify('00000000-0000-0000-0000-0000000000ff', null, 'letters', 'x_y', 'Hi', null, '/', null, null, 'k5')$$);
insert into results select 'B06 a missing dedupe key is rejected', pg_temp.fails($$select public.notify('00000000-0000-0000-0000-00000000000c', null, 'letters', 'x_y', 'Hi', null, '/', null, null, null)$$);
insert into results select 'B07 notifying the actor themselves creates nothing',
  public.notify(:'C', :'C', 'letters', 'x_y', 'Hi', null, '/', null, null, 'k7') is null and pg_temp.inbox(:'C') = 0;
select public.notify(:'C', :'P', 'letters', 'test_only', 'Test', null, '/', null, null, 'k8') is not null as first_ok \gset
select public.notify(:'C', :'P', 'letters', 'test_only', 'Test', null, '/', null, null, 'k8') is null as repeat_ignored \gset
insert into results select 'B08 a valid call works without a prefs row (defaults: push skipped) and a repeat is ignored',
  :'first_ok'::boolean and :'repeat_ignored'::boolean and pg_temp.inbox(:'C') = 1
  and (select push_state = 'skipped' from public.notifications where dedupe_key = 'k8');
delete from public.notifications where dedupe_key = 'k8';

-- ================================================================ C · prefs (Cristian, Paige)
set role authenticated;
select pg_temp.as_user(:'C');
insert into results select 'C01 a signed-in user can''t call notify()', pg_temp.fails($$select public.notify('00000000-0000-0000-0000-00000000000a', null, 'letters', 'x_y', 'Hi', null, '/', null, null, 'kc1')$$);
insert into results select 'C02 a signed-in user can''t insert a notification', pg_temp.fails($$insert into public.notifications(recipient_id, category, kind, title, dedupe_key) values ('00000000-0000-0000-0000-00000000000a','letters','x_y','Fake','kc2')$$);
insert into results select 'C03 Cristian creates his own prefs row', pg_temp.touched($$insert into public.notification_prefs(user_id) values ('00000000-0000-0000-0000-00000000000c')$$) = 1;
insert into results select 'C04 Cristian can''t create a prefs row for Paige', pg_temp.fails($$insert into public.notification_prefs(user_id) values ('00000000-0000-0000-0000-00000000000a')$$);
insert into results select 'C05 an unknown time zone is rejected', pg_temp.fails($$update public.notification_prefs set timezone = 'Mars/Olympus'$$);
insert into results select 'C06 a non-boolean category switch is rejected', pg_temp.fails($$update public.notification_prefs set categories = '{"letters": "yes"}'$$);
insert into results select 'C07 quiet hours need both a start and an end', pg_temp.fails($$update public.notification_prefs set quiet_start = '23:00'$$)
  and pg_temp.touched($$update public.notification_prefs set quiet_start = '23:00', quiet_end = '08:00', timezone = 'Australia/Sydney'$$) = 1;
insert into results select 'C08 Cristian can''t move his prefs row to someone else', pg_temp.fails($$update public.notification_prefs set user_id = '00000000-0000-0000-0000-00000000000a'$$);
insert into results select 'C09 the defaults are safe: push off, all categories on',
  (select not push_enabled and categories = '{"letters": true, "adventures": true, "memories": true, "monthly_reset": true}' from public.notification_prefs);
select pg_temp.as_user(:'P');
insert into public.notification_prefs(user_id) values (:'P');
insert into results select 'C10 Paige sees only her own prefs row', (select count(*) = 1 and bool_and(user_id = :'P') from public.notification_prefs);
insert into results select 'C11 Paige can''t change Cristian''s prefs', pg_temp.touched($$update public.notification_prefs set push_enabled = true where user_id = '00000000-0000-0000-0000-00000000000c'$$) = 0;

-- ================================================================ D · letters
select pg_temp.as_user(:'C');
insert into future_letters(id, kind, recipient_id, unlock_date, unlock_tz) values (:'L5','to_partner',:'P','2030-01-01','UTC');
insert into future_letter_details(letter_id, title) values (:'L5','Secret title for Paige');
insert into future_letter_parts(letter_id, body) values (:'L5','Secret letter text');
select letter_seal(:'L5');
insert into future_letters(id, kind, recipient_id, unlock_date, unlock_tz) values (:'L6','to_partner',:'P','2030-01-01','UTC');
insert into future_letter_parts(letter_id, body) values (:'L6','Not yet');
select letter_seal(:'L6');
insert into future_letters(id, kind, unlock_date, unlock_tz) values (:'L2','personal','2030-01-01','UTC');
insert into future_letter_parts(letter_id, body) values (:'L2','Note to self');
select letter_seal(:'L2');
insert into future_letters(id, kind, unlock_date, unlock_tz) values (:'L3','shared','2030-01-01','UTC');
insert into future_letter_parts(letter_id, body) values (:'L3','Our shared text');
select letter_set_ready(:'L3', true);
select pg_temp.as_user(:'P');
select letter_set_ready(:'L3', true);
select pg_temp.as_user(:'C');
select pg_temp.time_passes(:'L3');
select pg_temp.time_passes(:'L5');
select pg_temp.time_passes(:'L2');
-- Cristian opening his own personal letter: no notification for anyone
insert into future_letter_marks(letter_id, user_id, opened_at) values (:'L2', :'C', now());
insert into results select 'D01 opening your own personal letter notifies nobody', pg_temp.inbox(:'C') = 0 and pg_temp.inbox(:'P') = 0;
select pg_temp.as_user(:'P');
-- a mark set on a letter that can't be read yet (the 012 policy allows the mark) → nothing
insert into future_letter_marks(letter_id, user_id, opened_at) values (:'L6', :'P', now());
insert into future_letter_marks(letter_id, user_id, opened_at) values (:'L3', :'P', now());
insert into results select 'D02b opening a SHARED letter notifies nobody', pg_temp.inbox(:'C') = 0;
insert into results select 'D02 a mark on a letter that is not readable yet notifies nobody', pg_temp.inbox(:'C') = 0;
-- Paige opens the readable letter
insert into future_letter_marks(letter_id, user_id, opened_at) values (:'L5', :'P', now());
insert into results select 'D03 Paige opens Cristian''s letter → Cristian gets exactly one notification', pg_temp.inbox(:'C', 'letters') = 1;
insert into results select 'D04 …and Paige (who acted) gets none', pg_temp.inbox(:'P') = 0;
update future_letter_marks set archived_at = now() where letter_id = :'L5' and user_id = :'P';
update future_letter_marks set opened_at = now() where letter_id = :'L5' and user_id = :'P';
insert into results select 'D05 archiving or opening again adds nothing', pg_temp.inbox(:'C', 'letters') = 1;
select pg_temp.as_user(:'C');
insert into results select 'D06 Cristian reads it: "Paige opened your letter", no title, no text, links to the letter',
  (select title = 'Paige opened your letter' and body is null and url = '/future/letters/' || :'L5' and entity_id = :'L5'
          and actor_id = :'P' and read_at is null from public.notifications where category = 'letters' and entity_id = :'L5')
  and (select count(*) = 1 from public.notifications where category = 'letters');

-- ================================================================ E · adventures (Paige acts)
select pg_temp.as_user(:'P');
insert into bucket_list_items(id, title, status, owner) values (:'A1','Sunrise at Uluru','planned','shared');
insert into results select 'E01 creating a planned adventure notifies nobody', pg_temp.inbox(:'C', 'adventures') = 0;
update bucket_list_items set status = 'completed' where id = :'A1';
insert into results select 'E02 completing a shared adventure (status) → one notification for Cristian', pg_temp.inbox(:'C', 'adventures') = 1;
update bucket_list_items set notes = 'it was cold' where id = :'A1';
update bucket_list_items set done = false where id = :'A1';
update bucket_list_items set done = true where id = :'A1';
insert into results select 'E03 editing, un-completing and completing again adds nothing', pg_temp.inbox(:'C', 'adventures') = 1;
insert into bucket_list_items(id, title, done, owner) values (:'A2','Old way tick','false','shared');
update bucket_list_items set done = true where id = :'A2';
insert into results select 'E04 ticked the old way (done = true) also counts once', pg_temp.inbox(:'C', 'adventures') = 2;
insert into bucket_list_items(id, title, status, owner) values (:'A3','Paige only','planned','green');
update bucket_list_items set status = 'completed' where id = :'A3';
insert into results select 'E05 completing a PRIVATE adventure notifies nobody', pg_temp.inbox(:'C', 'adventures') = 2;
insert into bucket_list_items(id, title, status, owner) values (:'A4','Logged as done','completed','shared');
insert into results select 'E06 adding a shared adventure that is already completed → one notification', pg_temp.inbox(:'C', 'adventures') = 3;
insert into bucket_list_items(id, title, done, done_at, owner, created_at) values (:'A5','Restored old one', true, now() - interval '2 years', 'shared', now() - interval '2 years');
insert into results select 'E07 re-adding an OLD completed adventure (undo of a delete) notifies nobody', pg_temp.inbox(:'C', 'adventures') = 3;
insert into results select 'E08 Paige got nothing for her own actions', pg_temp.inbox(:'P') = 0;
select pg_temp.as_user(:'C');
insert into results select 'E09 the text is generic: "Our Adventures" / "Paige completed a shared adventure." (no adventure title)',
  (select title = 'Our Adventures' and body = 'Paige completed a shared adventure.' and url = '/future/experiences/' || :'A1'
     from public.notifications where entity_id = :'A1')
  and (select bool_and(title = 'Our Adventures' and body = 'Paige completed a shared adventure.') from public.notifications where category = 'adventures');

-- ================================================================ F · memories (Cristian acts)
select pg_temp.as_user(:'C');
insert into memories(path, caption, scope) values ('memories/shared/1.jpg','Secret caption one','shared');
insert into memories(path, caption, scope) values ('memories/shared/2.jpg','Secret caption two','shared');
insert into memories(path, caption, scope) values ('memories/shared/3.jpg',null,'shared');
insert into results select 'F01 three shared memories → ONE notification for Paige', pg_temp.inbox(:'P', 'memories') = 1;
insert into results select 'F02 Cristian (who acted) can''t see Paige''s inbox and got nothing himself', (select count(*) = 0 from public.notifications where category = 'memories');
insert into memories(path, caption, scope) values ('memories/blue/4.jpg','Mine','blue');
insert into results select 'F03 a PRIVATE memory changes nothing', pg_temp.inbox(:'P', 'memories') = 1 and pg_temp.inbox(:'C', 'memories') = 0;
insert into memories(path, caption, scope, created_at) values ('memories/shared/old.jpg','Old','shared', now() - interval '3 days');
insert into results select 'F04 re-adding an old memory (undo of a delete) is not counted', pg_temp.inbox(:'P', 'memories') = 1;
select pg_temp.as_user(:'P');
insert into results select 'F05 Paige reads "Cristian added 3 memories", no captions',
  (select group_count = 3 and title = 'Cristian added 3 memories' and body is null and url = '/memories' from public.notifications where category = 'memories');
select public.notification_mark_all_read();
select pg_temp.as_user(:'C');
insert into memories(path, scope) values ('memories/shared/5.jpg','shared');
select pg_temp.as_user(:'P');
insert into results select 'F06 a 4th memory in the same window updates the count and makes it unread again',
  (select group_count = 4 and title = 'Cristian added 4 memories' and read_at is null from public.notifications where category = 'memories');
update public.notification_prefs set categories = categories || '{"memories": false}';
select pg_temp.as_user(:'C');
insert into memories(path, scope) values ('memories/shared/6.jpg','shared');
insert into results select 'F07 with "memories" switched off, Paige gets nothing new', pg_temp.inbox(:'P', 'memories') = 1;
reset role;
insert into results select 'F08 …and the existing group was not updated either', (select group_count = 4 from public.notifications where recipient_id = :'P' and category = 'memories');
set role authenticated;

-- ================================================================ G · monthly reset (Paige acts)
select pg_temp.as_user(:'P');
insert into monthly_reflections(month, scope, achieve) values ('2026-12','shared','Travel more');
insert into results select 'G01 starting the shared reset notifies nobody', pg_temp.inbox(:'C', 'monthly_reset') = 0;
update monthly_reflections set closed_at = now() where month = '2026-12' and scope = 'shared';
insert into results select 'G02 completing it → one notification for Cristian', pg_temp.inbox(:'C', 'monthly_reset') = 1;
update monthly_reflections set closed_at = null where month = '2026-12' and scope = 'shared';
update monthly_reflections set closed_at = now() where month = '2026-12' and scope = 'shared';
insert into results select 'G03 re-opening and completing again adds nothing', pg_temp.inbox(:'C', 'monthly_reset') = 1;
insert into monthly_reflections(month, scope, closed_at) values ('2026-11','green', now());
insert into results select 'G04 completing a PRIVATE reset notifies nobody', pg_temp.inbox(:'C', 'monthly_reset') = 1 and pg_temp.inbox(:'P') = 1;
select pg_temp.as_user(:'C');
insert into results select 'G05 the text names the month, nothing written in the reset',
  (select title = 'Paige completed the Monthly Reset' and body = 'December 2026' and url = '/monthly-reset' from public.notifications where category = 'monthly_reset');

-- ================================================================ H · push preference → push_state
select pg_temp.as_user(:'C');
update public.notification_prefs set push_enabled = true;
select pg_temp.as_user(:'P');
insert into bucket_list_items(id, title, status, owner) values (:'A6','Push test','completed','shared');
reset role;
insert into results select 'H01 with push on, a new notification waits for the sender (pending); older ones stay skipped',
  (select push_state = 'pending' from public.notifications where entity_id = :'A6')
  and (select push_state = 'skipped' from public.notifications where entity_id = :'A1');
set role authenticated;

-- ================================================================ I · reading and marking (RLS)
select pg_temp.as_user(:'C');
insert into results select 'I01 Cristian sees exactly his own notifications', (select count(*) from public.notifications) = pg_temp.inbox(:'C')
  and (select count(*) from public.notifications where recipient_id <> :'C') = 0;
insert into results select 'I02 Cristian can''t mark Paige''s notifications as read', pg_temp.touched($$update public.notifications set read_at = now() where recipient_id = '00000000-0000-0000-0000-00000000000a'$$) = 0;
insert into results select 'I03 notification_mark_read on an id that is not yours returns false', not public.notification_mark_read(gen_random_uuid());
reset role;
create temp table paige_note as select id from public.notifications where recipient_id = :'P' limit 1;
grant select on paige_note to authenticated, anon, service_role;
set role authenticated;
select pg_temp.as_user(:'C');
insert into results select 'I04 …even with its real id', not public.notification_mark_read((select id from paige_note));
reset role;
insert into results select 'I05 …and Paige''s notification is still unread', (select read_at is null from public.notifications where id = (select id from paige_note));
set role authenticated;
select pg_temp.as_user(:'C');
insert into results select 'I06 Cristian can''t change a title, the recipient or the push state', pg_temp.fails($$update public.notifications set title = 'x'$$)
  and pg_temp.fails($$update public.notifications set recipient_id = '00000000-0000-0000-0000-00000000000a'$$)
  and pg_temp.fails($$update public.notifications set push_state = 'sent'$$);
insert into results select 'I07 Cristian can''t delete notifications', pg_temp.fails($$delete from public.notifications$$);
insert into results select 'I08 marking one read works once', public.notification_mark_read((select id from public.notifications where category = 'letters'))
  and not public.notification_mark_read((select id from public.notifications where category = 'letters'));
select pg_temp.inbox(:'C') - 1 as expect_unread \gset
select public.notification_mark_all_read() as marked \gset
insert into results select 'I09 marking all read returns how many were unread', :'marked'::int = :'expect_unread'::int
  and (select count(*) = 0 from public.notifications where read_at is null);

-- ================================================================ J · push subscriptions
select pg_temp.as_user(:'C');
select public.push_subscribe(:'EP', :'K1', :'K2', 'iPhone', 'test') is not null as sub_ok \gset
insert into results select 'J01 Cristian registers a device', :'sub_ok'::boolean and (select count(*) = 1 from public.push_subscriptions);
select public.push_subscribe(:'EP', :'K1', :'K2', 'iPhone', 'test') is not null as sub_ok \gset
insert into results select 'J02 registering the same device again does not duplicate it', :'sub_ok'::boolean and (select count(*) = 1 from public.push_subscriptions);
insert into results select 'J03 a non-https or unknown push service is rejected', pg_temp.fails($$select public.push_subscribe('http://fcm.googleapis.com/x', 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', 'tBHItJI5svbpez7KI4CCXg')$$)
  and pg_temp.fails($$select public.push_subscribe('https://evil.example/x', 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', 'tBHItJI5svbpez7KI4CCXg')$$)
  and pg_temp.fails($$select public.push_subscribe('https://fcm.googleapis.com.evil.example/x', 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', 'tBHItJI5svbpez7KI4CCXg')$$);
insert into results select 'J04 malformed keys are rejected', pg_temp.fails($$select public.push_subscribe('https://fcm.googleapis.com/fcm/send/z', 'short', 'tBHItJI5svbpez7KI4CCXg')$$);
insert into results select 'J05 direct insert or update of push_subscriptions is refused',
  pg_temp.fails($$insert into public.push_subscriptions(user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-00000000000c','https://fcm.googleapis.com/fcm/send/q','BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM','tBHItJI5svbpez7KI4CCXg')$$)
  and pg_temp.fails($$update public.push_subscriptions set user_id = '00000000-0000-0000-0000-00000000000a'$$);
select pg_temp.as_user(:'P');
insert into results select 'J06 Paige can''t see or delete Cristian''s device', (select count(*) = 0 from public.push_subscriptions)
  and pg_temp.touched($$delete from public.push_subscriptions$$) = 0 and not public.push_unsubscribe('https://fcm.googleapis.com/fcm/send/test-device-1');
reset role;
insert into results select 'J07 …it is still there', (select count(*) = 1 from public.push_subscriptions where user_id = :'C');
set role authenticated;
select pg_temp.as_user(:'P');
select public.push_subscribe(:'EP', :'K1', :'K2', 'Shared iPad', null);
insert into results select 'J08 the same device signed in as Paige moves to Paige (one row)', (select count(*) = 1 from public.push_subscriptions);
select pg_temp.as_user(:'C');
insert into results select 'J09 …and Cristian no longer sees it nor can remove it', (select count(*) = 0 from public.push_subscriptions)
  and not public.push_unsubscribe(:'EP');
select pg_temp.as_user(:'P');
select public.push_unsubscribe(:'EP') as unsub_ok \gset
insert into results select 'J10 Paige unsubscribes it', :'unsub_ok'::boolean and (select count(*) = 0 from public.push_subscriptions);

-- ================================================================ K · strangers, anon, service_role, direct DB
select pg_temp.as_user(:'X');
insert into results select 'K01 a signed-in stranger sees no notifications, prefs or devices', (select count(*) = 0 from public.notifications)
  and (select count(*) = 0 from public.notification_prefs) and (select count(*) = 0 from public.push_subscriptions);
insert into results select 'K02 a stranger can''t register a device or create prefs', pg_temp.fails($$select public.push_subscribe('https://fcm.googleapis.com/fcm/send/s', 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', 'tBHItJI5svbpez7KI4CCXg')$$)
  and pg_temp.fails($$insert into public.notification_prefs(user_id) values ('00000000-0000-0000-0000-0000000000ff')$$);
insert into results select 'K03 a stranger marking everything read touches nothing', public.notification_mark_all_read() = 0;
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '{"role":"anon"}', false);
insert into results select 'K04 anon can''t read notifications, prefs or devices', pg_temp.fails($$select 1 from public.notifications$$)
  and pg_temp.fails($$select 1 from public.notification_prefs$$) and pg_temp.fails($$select 1 from public.push_subscriptions$$);
insert into results select 'K05 anon can''t call any 014 function', pg_temp.fails($$select public.notification_mark_all_read()$$)
  and pg_temp.fails($$select public.push_unsubscribe('x')$$) and pg_temp.fails($$select public.notify_actor()$$);
reset role;
select pg_temp.as_nobody();
create temp table before_direct as select count(*) as n from public.notifications;
grant select on before_direct to authenticated, anon, service_role;
update bucket_list_items set status = 'planned' where id = :'A4';
update bucket_list_items set status = 'completed' where id = :'A4';
insert into bucket_list_items(title, status, owner) values ('Restored by the admin', 'completed', 'shared');
insert into memories(path, scope) values ('memories/shared/restore.jpg','shared');
insert into results select 'K06 direct database work (restore, SQL editor) creates no notifications', (select count(*) from public.notifications) = (select n from before_direct);
set role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
insert into memories(path, scope) values ('memories/shared/edge.jpg','shared');
insert into results select 'K07 service_role writes (Edge Functions) create no notifications', (select count(*) from public.notifications) = (select n from before_direct);
select set_config('request.jwt.claims', '{"role":"service_role","sub":"00000000-0000-0000-0000-00000000000c"}', false);
insert into bucket_list_items(title, status, owner) values ('Completed by a server job', 'completed', 'shared');
insert into results select 'K07b …even when the server request carries a person''s id', (select count(*) from public.notifications) = (select n from before_direct);
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
insert into results select 'K08 service_role (the future sender) may call notify()', public.notify(:'P', null, 'letters', 'server_test', 'Server test', null, '/', null, null, 'srv1') is not null;
reset role;
select pg_temp.as_nobody();
delete from public.notifications where dedupe_key = 'srv1';

-- ================================================================ L · a notification problem never blocks the action
alter table public.notifications add constraint tmp_block_adventures check (category <> 'adventures') not valid;
set role authenticated;
select pg_temp.as_user(:'P');
insert into results select 'L01 if a notification can''t be created, completing the adventure still works',
  pg_temp.touched($$insert into bucket_list_items(title, status, owner) values ('Works anyway','completed','shared')$$) = 1;
reset role;
select pg_temp.as_nobody();
alter table public.notifications drop constraint tmp_block_adventures;
insert into results select 'L02 …and no notification was created for it', not exists (select 1 from public.notifications n join public.bucket_list_items b on b.id = n.entity_id where b.title = 'Works anyway');

-- ================================================================ M · nothing private ever ends up in a notification
insert into results select 'M01 no notification contains a letter title, letter text, memory caption or adventure title',
  not exists (select 1 from public.notifications where coalesce(title,'') || ' ' || coalesce(body,'') ~* '(secret|note to self|not yet|caption|mine|travel more|uluru|old way|logged as done|push test|works anyway|restored|server job|paige only|“)');
insert into results select 'M02 nobody was ever notified about their own action', not exists (select 1 from public.notifications where actor_id = recipient_id);
insert into results select 'M03 no duplicates: each (recipient, dedupe key) appears once',
  not exists (select 1 from public.notifications group by recipient_id, dedupe_key having count(*) > 1);
insert into results select 'M04 every notification has a link inside the app', (select bool_and(url ~ '^/([^/\\]|$)') from public.notifications);

-- ================================================================ N · UPDATE without WHERE, and repeats after a notification was deleted
-- N01–N04 · M4: an UPDATE with NO WHERE clause. PostgreSQL applies the SELECT policy to an UPDATE only
-- when the UPDATE reads columns (WHERE / RETURNING), so this checks the UPDATE policy on its own.
reset role;
select pg_temp.as_nobody();
update public.notifications set read_at = null;                 -- both inboxes unread again (superuser set-up)
create temp table n_paige_before as select id, read_at, title, body, updated_at from public.notifications where recipient_id = :'P';
create temp table n_counts as select (select count(*) from public.notifications where recipient_id = :'C') as c_rows,
                                     (select count(*) from public.notifications where recipient_id = :'P') as p_rows;
grant select on n_paige_before, n_counts to authenticated;
set role authenticated;
select pg_temp.as_user(:'C');
insert into results select 'N01 set-up: Cristian and Paige both have unread notifications of their own',
  (select c_rows > 0 and p_rows > 0 from n_counts);
insert into results select 'N02 Cristian''s UPDATE with no WHERE touches exactly his own notifications',
  pg_temp.touched($$update public.notifications set read_at = now()$$) = (select c_rows from n_counts);
reset role;
insert into results select 'N03 …and none of Paige''s notifications changed (read_at, title, body, updated_at all identical)',
  (select count(*) from public.notifications n join n_paige_before b using (id)
    where n.read_at is not distinct from b.read_at and n.title = b.title and n.body is not distinct from b.body and n.updated_at = b.updated_at)
  = (select p_rows from n_counts)
  and (select count(*) from public.notifications where recipient_id = :'P' and read_at is not null) = 0;
insert into results select 'N04 …while all of Cristian''s own notifications are now read (policy + read_at column grant)',
  (select count(*) = 0 from public.notifications where recipient_id = :'C' and read_at is null);
set role authenticated;
select pg_temp.as_user(:'C');
insert into results select 'N05 an UPDATE with no WHERE of any other column is refused outright (column privilege)',
  pg_temp.fails($$update public.notifications set title = 'x'$$) and pg_temp.fails($$update public.notifications set recipient_id = '00000000-0000-0000-0000-00000000000c'$$);

-- N10–N12 · M2: a letter that was already opened, its notification deleted (as a future clean-up would),
-- then the mark is updated again with opened_at still set. Guard under test: old.opened_at is not null.
reset role;
select pg_temp.as_nobody();
delete from public.notifications where category = 'letters' and entity_id = :'L5';
insert into results select 'N10 set-up: the letter''s notification has been deleted and the mark still says opened',
  (select count(*) = 0 from public.notifications where category = 'letters')
  and (select opened_at is not null from public.future_letter_marks where letter_id = :'L5' and user_id = :'P');
set role authenticated;
select pg_temp.as_user(:'P');
update future_letter_marks set opened_at = opened_at where letter_id = :'L5' and user_id = :'P';
insert into results select 'N11 updating opened_at to the same value does not notify again', pg_temp.inbox(:'C', 'letters') = 0;
update future_letter_marks set opened_at = now() where letter_id = :'L5' and user_id = :'P';
insert into results select 'N12 updating opened_at to a new time (still opened) does not notify again either', pg_temp.inbox(:'C', 'letters') = 0;

-- N20–N24 · M3: an adventure that is already completed, its notification deleted, updated again with
-- done staying true. Guard under test: old.done is true. Then a REAL new transition, for contrast.
reset role;
select pg_temp.as_nobody();
-- superuser view: Cristian's notifications about one entity (Paige can't see them through RLS)
create or replace function pg_temp.ent(e uuid) returns bigint language sql security definer as $$
  select count(*) from public.notifications where entity_id = e and recipient_id = '00000000-0000-0000-0000-00000000000c' $$;
grant execute on function pg_temp.ent(uuid) to authenticated;
delete from public.notifications where category = 'adventures' and entity_id = :'A1';
insert into results select 'N20 set-up: the adventure''s notification has been deleted and the adventure is still completed',
  (select count(*) = 0 from public.notifications where entity_id = :'A1')
  and (select done and status = 'completed' from public.bucket_list_items where id = :'A1');
set role authenticated;
select pg_temp.as_user(:'P');
update bucket_list_items set status = 'completed' where id = :'A1';
update bucket_list_items set done = true where id = :'A1';
insert into results select 'N21 re-saving an already completed adventure (status / done unchanged) does not notify again',
  pg_temp.ent(:'A1') = 0;
update bucket_list_items set status = 'planned' where id = :'A1';
insert into results select 'N22 un-completing it notifies nobody', pg_temp.ent(:'A1') = 0;
update bucket_list_items set status = 'completed' where id = :'A1';
insert into results select 'N23 a REAL new transition (not completed → completed) after the deletion DOES notify again (documented behaviour)',
  pg_temp.ent(:'A1') = 1;
update bucket_list_items set done = false where id = :'A1';
update bucket_list_items set done = true where id = :'A1';
insert into results select 'N24 …but while that notification exists, another real transition does not duplicate it (dedupe key)',
  pg_temp.ent(:'A1') = 1;
reset role;

-- N30–N33 · Monthly Reset: the same distinction (re-save of a completed reset vs a real reopen → close)
select pg_temp.as_nobody();
delete from public.notifications where category = 'monthly_reset';
create or replace function pg_temp.mr() returns bigint language sql security definer as $$
  select count(*) from public.notifications where category = 'monthly_reset' and recipient_id = '00000000-0000-0000-0000-00000000000c' $$;
grant execute on function pg_temp.mr() to authenticated;
insert into results select 'N30 set-up: the reset''s notification has been deleted and the shared reset is still completed',
  pg_temp.mr() = 0 and (select closed_at is not null from public.monthly_reflections where month = '2026-12' and scope = 'shared');
set role authenticated;
select pg_temp.as_user(:'P');
update monthly_reflections set closed_at = closed_at where month = '2026-12' and scope = 'shared';
update monthly_reflections set closed_at = now() where month = '2026-12' and scope = 'shared';
insert into results select 'N31 re-saving an already completed reset (closed_at stays set) does not notify again', pg_temp.mr() = 0;
update monthly_reflections set closed_at = null where month = '2026-12' and scope = 'shared';
update monthly_reflections set closed_at = now() where month = '2026-12' and scope = 'shared';
insert into results select 'N32 a REAL reopen → complete after the deletion DOES notify again (documented behaviour)', pg_temp.mr() = 1;
update monthly_reflections set closed_at = null where month = '2026-12' and scope = 'shared';
update monthly_reflections set closed_at = now() where month = '2026-12' and scope = 'shared';
insert into results select 'N33 …but while that notification exists, another reopen → complete does not duplicate it', pg_temp.mr() = 1;
reset role;

-- ================================================================ P · device clock vs server time (014 v4)
-- The app sends created_at / opened_at / closed_at from the device clock. v4 never decides with it:
-- letters and Monthly Reset have no age test, new memories get created_at from PostgreSQL.
-- Device clock simulated with now() ± an interval. Separate layers: P = time; N = guards and keys.
\set L7 '14000000-0000-0000-0000-000000000007'
\set L8 '14000000-0000-0000-0000-000000000008'
\set L9 '14000000-0000-0000-0000-000000000009'
\set LA '14000000-0000-0000-0000-00000000000a'
\set LB '14000000-0000-0000-0000-00000000000b'
reset role;
select pg_temp.as_nobody();
create or replace function pg_temp.cm() returns bigint language sql security definer as $$
  select coalesce(sum(group_count), 0) from public.notifications where category = 'memories' and recipient_id = '00000000-0000-0000-0000-00000000000c' $$;
create or replace function pg_temp.cn(e uuid) returns bigint language sql security definer as $$
  select count(*) from public.notifications where entity_id = e $$;
create or replace function pg_temp.cmr(m text) returns bigint language sql security definer as $$
  select count(*) from public.notifications where dedupe_key = 'monthly_reset_completed:' || m $$;
grant execute on all functions in schema pg_temp to authenticated;
-- memories: Paige acts, Cristian is the recipient (his "memories" switch is on)
set role authenticated;
select pg_temp.as_user(:'P');
select pg_temp.cm() as m0 \gset
with i as (insert into memories(path, scope) values ('memories/shared/p01.jpg','shared') returning created_at, updated_at)
insert into results select 'P01 a NEW memory sent without created_at/updated_at (app v4) gets both from PostgreSQL: equal to the same transaction''s now()',
  (select created_at = now() and updated_at = now() from i);
insert into results select 'P02 …and it notifies (+1)', pg_temp.cm() = :m0 + 1;
insert into memories(path, scope, created_at, updated_at) values ('memories/shared/p03.jpg','shared', now() - interval '2 hours', now() - interval '2 hours');
insert into results select 'P03 OLD app, device clock 2 h behind: skipped (with a WARNING, checked in clock_skew_test.sh)', pg_temp.cm() = :m0 + 1;
insert into memories(path, scope, created_at, updated_at) values ('memories/shared/p04.jpg','shared', now() + interval '2 hours', now() + interval '2 hours');
insert into results select 'P04 OLD app, device clock 2 h ahead: notified', pg_temp.cm() = :m0 + 2;
insert into memories(path, scope, created_at, updated_at) values ('memories/shared/p05.jpg','shared', now() - interval '30 minutes', now() - interval '30 minutes');
insert into results select 'P05 OLD app, device clock 30 min behind (< 1 h): notified', pg_temp.cm() = :m0 + 3;
insert into memories(id, path, scope, caption, memory_date, created_at, updated_at)
  values ('34000000-0000-0000-0000-000000000006','memories/shared/p06.jpg','shared','Undo caption','2025-06-01', now() - interval '3 days', now() - interval '2 days');
insert into results select 'P06 UNDO of a 3-day-old memory (original row re-inserted): not notified',
  pg_temp.cm() = :m0 + 3;
reset role;
insert into results select 'P07 …and the restored row keeps its original created_at, updated_at and memory_date',
  (select created_at between now() - interval '3 days 1 minute' and now() - interval '3 days' + interval '1 minute'
      and updated_at between now() - interval '2 days 1 minute' and now() - interval '2 days' + interval '1 minute'
      and memory_date = '2025-06-01' and caption = 'Undo caption'
     from public.memories where id = '34000000-0000-0000-0000-000000000006');
set role authenticated;
select pg_temp.as_user(:'P');
insert into memories(path, scope, memory_date) values ('memories/shared/p08.jpg','shared', current_date - 183);
insert into results select 'P08 a memory OF six months ago (memory_date), added now: notified', pg_temp.cm() = :m0 + 4;

-- letters: Cristian writes three to_partner letters to Paige, all readable; one dated 6 months ago
select pg_temp.as_user(:'C');
insert into future_letters(id, kind, recipient_id, unlock_date, unlock_tz) values (:'L7','to_partner',:'P','2030-01-01','UTC'),(:'L8','to_partner',:'P','2030-01-01','UTC'),(:'L9','to_partner',:'P','2030-01-01','UTC'),(:'LA','to_partner',:'P','2030-01-01','UTC');
insert into future_letter_parts(letter_id, body) values (:'L7','a'),(:'L8','b'),(:'L9','c'),(:'LA','d');
select letter_seal(:'L7') \gset
select letter_seal(:'L8') \gset
select letter_seal(:'L9') \gset
select letter_seal(:'LA') \gset
reset role;
select pg_temp.time_passes(:'L7') \gset
select pg_temp.time_passes(:'L8') \gset
select pg_temp.time_passes(:'L9') \gset
set session_replication_role = replica;
update public.future_letters set created_at = now() - interval '6 months' where id = :'L9';
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user(:'P');
insert into future_letter_marks(letter_id, user_id, opened_at) values (:'L7', :'P', now() - interval '2 hours');
insert into results select 'P10 letter opened with the device clock 2 h behind (new mark): notified', pg_temp.cn(:'L7') = 1;
insert into future_letter_marks(letter_id, user_id, opened_at, archived_at) values (:'L8', :'P', null, null);
update future_letter_marks set opened_at = now() + interval '2 hours' where letter_id = :'L8' and user_id = :'P';
insert into results select 'P11 letter opened with the device clock 2 h ahead (mark: not opened → opened): notified', pg_temp.cn(:'L8') = 1;
insert into future_letter_marks(letter_id, user_id, opened_at) values (:'L9', :'P', now());
insert into results select 'P12 a letter written six months ago, opened now: notified', pg_temp.cn(:'L9') = 1;
-- not legitimate openings: none may notify, whatever their dates
insert into future_letter_marks(letter_id, user_id, opened_at) values (:'LA', :'P', now() - interval '3 months');
insert into results select 'P13 an old-dated mark on a letter that can''t be read yet: not notified (readability check)', pg_temp.cn(:'LA') = 0;
select pg_temp.as_user(:'C');
insert into future_letter_marks(letter_id, user_id, opened_at) values (:'L7', :'C', now() - interval '3 months');
insert into results select 'P14 the AUTHOR marking his own letter as opened: not notified (recipient check)', pg_temp.cn(:'L7') = 1;
reset role;
select pg_temp.as_nobody();
delete from public.future_letter_marks where letter_id = :'L9';
delete from public.notifications where entity_id = :'L9';
insert into public.future_letter_marks(letter_id, user_id, opened_at) values (:'L9', :'P', now() - interval '6 months');
insert into results select 'P15 an opened mark restored directly in the database (no signed-in request): not notified', pg_temp.cn(:'L9') = 0;
set role authenticated;
select pg_temp.as_user(:'P');
update future_letter_marks set archived_at = now() - interval '1 year' where letter_id = :'L8' and user_id = :'P';
insert into results select 'P16 archiving an opened letter (any date) does not notify again', pg_temp.cn(:'L8') = 1;

-- Monthly Reset (shared), Paige completes, Cristian is told
insert into monthly_reflections(month, scope, closed_at) values ('2026-10','shared', now() - interval '2 hours');
insert into results select 'P20 reset created already completed, device clock 2 h behind: notified', pg_temp.cmr('2026-10') = 1;
insert into monthly_reflections(month, scope, achieve) values ('2026-09','shared','x');
update monthly_reflections set closed_at = now() - interval '2 hours' where month = '2026-09' and scope = 'shared';
insert into results select 'P21 reset open → completed, device clock 2 h behind: notified', pg_temp.cmr('2026-09') = 1;
insert into monthly_reflections(month, scope) values ('2026-08','shared');
update monthly_reflections set closed_at = now() + interval '2 hours' where month = '2026-08' and scope = 'shared';
insert into results select 'P22 reset open → completed, device clock 2 h ahead: notified', pg_temp.cmr('2026-08') = 1;
insert into monthly_reflections(month, scope, closed_at) values ('2026-07','green', now() - interval '5 months');
insert into monthly_reflections(month, scope) values ('2026-06','shared');
insert into results select 'P23 a PRIVATE reset completed, or a shared reset created open: not notified', pg_temp.cmr('2026-07') = 0 and pg_temp.cmr('2026-06') = 0;
reset role;
select pg_temp.as_nobody();
insert into public.monthly_reflections(month, scope, closed_at) values ('2026-05','shared', now() - interval '7 months');
insert into results select 'P24 a completed reset restored directly in the database: not notified', pg_temp.cmr('2026-05') = 0;

-- Adventures (logic unchanged in v4): old rows and device clocks
insert into public.bucket_list_items(id, title, status, owner, created_at, updated_at)
  values ('25000000-0000-0000-0000-000000000030','Old plan','planned','shared', now() - interval '6 months', now() - interval '6 months');
set role authenticated;
select pg_temp.as_user(:'P');
update bucket_list_items set status = 'completed' where id = '25000000-0000-0000-0000-000000000030';
insert into results select 'P30 an adventure created six months ago, still pending, completed now: notified', pg_temp.cn('25000000-0000-0000-0000-000000000030') = 1;
insert into bucket_list_items(id, title, status, owner, created_at) values ('25000000-0000-0000-0000-000000000031','Done on creation','completed','shared', now() - interval '2 hours');
insert into results select 'P31 adventure created already completed by a device 2 h behind: notified (done_at comes from the server)', pg_temp.cn('25000000-0000-0000-0000-000000000031') = 1;
insert into bucket_list_items(id, title, status, owner, done, done_at, created_at) values ('25000000-0000-0000-0000-000000000032','Undo of an old one','completed','shared', true, now() - interval '3 months', now() - interval '4 months');
insert into results select 'P32 UNDO of an adventure completed three months ago: not notified', pg_temp.cn('25000000-0000-0000-0000-000000000032') = 0;
reset role;

select case when ok then 'PASS' else 'FAIL' end as result, name from results order by ok nulls first, name;
select count(*) filter (where ok is not true) as failures, count(*) as total from results;
