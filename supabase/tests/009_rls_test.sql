-- RLS checks for migration 009, run against a LOCAL test database only
-- (never production). Simulates the two members and a stranger.
\set ON_ERROR_STOP on
\set QUIET on
insert into public.allowed_members(email, display_name, theme) values ('c@test.local','Cristian','blue'),('p@test.local','Paige','green') on conflict do nothing;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-00000000000c','c@test.local'),('00000000-0000-0000-0000-00000000000a','p@test.local') on conflict do nothing;
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create temp table results(name text, ok boolean);
grant all on results to authenticated;

-- ---- seed as Cristian
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into calendar_events(id,title,starts_at,ends_at,owner,is_private) values
 ('10000000-0000-0000-0000-000000000001','Shared dinner',now(),now()+interval '1h','shared',false),
 ('10000000-0000-0000-0000-000000000002','Cristian gym',now(),now()+interval '1h','blue',false),
 ('10000000-0000-0000-0000-000000000003','Cristian secret',now(),now()+interval '1h','blue',true);
insert into calendar_event_exceptions(event_id, occurrence_key, cancelled) values ('10000000-0000-0000-0000-000000000003','2027-01-01T10:00',true);
insert into calendar_event_places(event_id,label) values ('10000000-0000-0000-0000-000000000003','Secret spot');
insert into results select 'C sees own private', count(*)=3 from calendar_events;
do $$ begin
  begin insert into calendar_events(title,starts_at,ends_at,owner) values ('fake paige',now(),now(),'green');
        insert into results values ('C cannot create Paige event', false);
  exception when others then insert into results values ('C cannot create Paige event', true); end;
  begin insert into calendar_events(title,starts_at,ends_at,owner,is_private) values ('x',now(),now(),'shared',true);
        insert into results values ('shared cannot be private', false);
  exception when others then insert into results values ('shared cannot be private', true); end;
end $$;

-- ---- as Paige
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into results select 'P sees shared + C personal, not C private', array_agg(title order by title) = array['Cristian gym','Shared dinner'] from calendar_events;
insert into results select 'P cannot see private exception', count(*)=0 from calendar_event_exceptions;
insert into results select 'P cannot see private place link', count(*)=0 from calendar_event_places;
with u as (update calendar_events set title='hacked' where id='10000000-0000-0000-0000-000000000002' returning 1) insert into results select 'P cannot edit C personal', count(*)=0 from u;
with u as (update calendar_events set title='hacked' where id='10000000-0000-0000-0000-000000000003' returning 1) insert into results select 'P cannot edit C private', count(*)=0 from u;
with u as (delete from calendar_events where id='10000000-0000-0000-0000-000000000002' returning 1) insert into results select 'P cannot delete C personal', count(*)=0 from u;
with u as (update calendar_events set title='Shared dinner!' where id='10000000-0000-0000-0000-000000000001' returning 1) insert into results select 'P can edit shared', count(*)=1 from u;
do $$ begin
  begin update calendar_events set owner='green' where id='10000000-0000-0000-0000-000000000001';
        insert into results values ('P can take shared as own (allowed: both edit shared)', true);
  exception when others then insert into results values ('P can take shared as own (allowed: both edit shared)', false); end;
  update calendar_events set owner='shared' where id='10000000-0000-0000-0000-000000000001';
  begin update calendar_events set owner='blue' where id='10000000-0000-0000-0000-000000000001';
        insert into results values ('P cannot hand shared to C', false);
  exception when others then insert into results values ('P cannot hand shared to C', true); end;
  begin insert into calendar_event_exceptions(event_id, occurrence_key, cancelled) values ('10000000-0000-0000-0000-000000000002','2027-02-02T10:00',true);
        insert into results values ('P cannot add exception to C event', false);
  exception when others then insert into results values ('P cannot add exception to C event', true); end;
end $$;
insert into map_places(id,name,lat,lng) values ('20000000-0000-0000-0000-000000000001','Bondi Beach',-33.89,151.27);
insert into calendar_event_places(event_id,place_id,label) values ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Bondi Beach');
insert into map_place_visits(place_id, visited_on, event_id) values ('20000000-0000-0000-0000-000000000001','2027-01-10','10000000-0000-0000-0000-000000000001');

-- ---- back to Cristian: shared map collaboration
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
with u as (update map_places set status='visited' where id='20000000-0000-0000-0000-000000000001' returning 1) insert into results select 'C edits P place (shared map)', count(*)=1 from u;
do $$ begin
  begin insert into map_places(name,lat,lng) values ('bad',95,0); insert into results values ('lat range enforced', false);
  exception when others then insert into results values ('lat range enforced', true); end;
end $$;
-- deleting a place keeps the event and the link label
delete from map_places where id='20000000-0000-0000-0000-000000000001';
insert into results select 'place delete keeps event + label', (select count(*) from calendar_events where id='10000000-0000-0000-0000-000000000001')=1
  and (select label from calendar_event_places where event_id='10000000-0000-0000-0000-000000000001')='Bondi Beach'
  and (select place_id from calendar_event_places where event_id='10000000-0000-0000-0000-000000000001') is null;
-- deleting an event keeps visits
reset role;
insert into map_places(id,name,lat,lng) values ('20000000-0000-0000-0000-000000000002','Museum',-33.87,151.21);
insert into map_place_visits(place_id, event_id) values ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
delete from calendar_events where id='10000000-0000-0000-0000-000000000002';
insert into results select 'event delete keeps visit (event_id → null)', (select event_id is null from map_place_visits where place_id='20000000-0000-0000-0000-000000000002');
-- ---- stranger / anon
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ff');
insert into results select 'stranger sees no events', count(*)=0 from calendar_events;
insert into results select 'stranger sees no places', count(*)=0 from map_places;
reset role;
insert into results select 'anon has no table access', not has_table_privilege('anon','calendar_events','select') and not has_table_privilege('anon','map_places','select');
select case when ok then 'PASS' else 'FAIL' end as result, name from results;
select count(*) filter (where not ok) as failures from results;
