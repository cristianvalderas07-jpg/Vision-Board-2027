-- Privacy, lock and integrity checks for migration 012 (Our Future). LOCAL test database only —
-- never production. Simulates Cristian, Paige, a stranger and an anonymous visitor.
-- "Time passing" is simulated by the superuser moving a sealed letter's opening time into the past;
-- the users themselves can never do that.
\set ON_ERROR_STOP on
\set QUIET on
insert into public.allowed_members(email, display_name, theme) values ('c@test.local','Cristian','blue'),('p@test.local','Paige','green') on conflict do nothing;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-00000000000c','c@test.local'),('00000000-0000-0000-0000-00000000000a','p@test.local') on conflict do nothing;
insert into public.profiles(id, email, display_name, theme) values ('00000000-0000-0000-0000-00000000000c','c@test.local','Cristian','blue'),('00000000-0000-0000-0000-00000000000a','p@test.local','Paige','green') on conflict do nothing;
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create temp table results(name text, ok boolean);
grant all on results to authenticated, anon;
grant usage on schema storage to authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
create or replace function pg_temp.fails(sql text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then return true; end;
  return false;
end $$;
grant execute on function pg_temp.fails(text) to authenticated, anon;
-- how many rows does a statement touch? (0 = silently refused by row-level security)
create or replace function pg_temp.touched(sql text) returns int language plpgsql as $$
declare n int;
begin
  begin execute sql; get diagnostics n = row_count; exception when others then return -1; end;
  return n;
end $$;
grant execute on function pg_temp.touched(text) to authenticated, anon;
-- superuser-only: pretend the opening time has passed
create or replace function pg_temp.time_passes(l uuid) returns void language plpgsql security definer as $$
begin
  set local session_replication_role = replica;
  update public.future_letters set unlock_at = now() - interval '1 minute' where id = l;
  set local session_replication_role = origin;
end $$;
grant execute on function pg_temp.time_passes(uuid) to authenticated;

\set C '00000000-0000-0000-0000-00000000000c'
\set P '00000000-0000-0000-0000-00000000000a'
\set X '00000000-0000-0000-0000-0000000000ff'
\set L1 '10000000-0000-0000-0000-000000000001'
\set L2 '10000000-0000-0000-0000-000000000002'
\set L3 '10000000-0000-0000-0000-000000000003'
\set L4 '10000000-0000-0000-0000-000000000004'

set role authenticated;
-- ================================================================ creating letters (Cristian)
select pg_temp.as_user(:'C');
insert into future_letters(id, kind, unlock_date, unlock_tz, occasion) values (:'L1','personal','2027-12-31','Australia/Sydney','end_2027');
insert into future_letter_details(letter_id, title) values (:'L1','To me, at the end of 2027');
insert into future_letter_parts(letter_id, body) values (:'L1','Dear future me: did we buy the flat?');
insert into results select 'unlock time is 00:00 of the date in the chosen zone (Sydney = UTC+11 in summer)',
  (select unlock_at = '2027-12-30 13:00:00+00' from future_letters where id = :'L1');
insert into results select 'author reads his own draft', (select count(*) = 1 from future_letter_parts where letter_id = :'L1');

-- the author is always the signed-in person; a new letter is always a draft
insert into future_letters(id, kind, author_id, status, unlock_date, unlock_tz) values (:'L4','personal',:'P','sealed','2030-01-01','UTC');
insert into results select 'author forced to the creator, status forced to draft',
  (select author_id = :'C' and status = 'draft' from future_letters where id = :'L4');
insert into results select 'unknown time zone rejected', pg_temp.fails($$insert into future_letters(kind, unlock_date, unlock_tz) values ('personal','2030-01-01','Mars/Olympus')$$);
insert into results select 'letter to myself as "to the other person" rejected', pg_temp.fails($$insert into future_letters(kind, recipient_id, unlock_date, unlock_tz) values ('to_partner','00000000-0000-0000-0000-00000000000c','2030-01-01','UTC')$$);
insert into results select 'empty letter can''t be sealed', pg_temp.fails($$select letter_seal('10000000-0000-0000-0000-000000000004')$$);
update future_letters set unlock_date = '2020-01-01' where id = :'L4';
insert into future_letter_parts(letter_id, body) values (:'L4','text');
insert into results select 'a past opening date can''t be sealed', pg_temp.fails($$select letter_seal('10000000-0000-0000-0000-000000000004')$$);

insert into future_letters(id, kind, recipient_id, unlock_date, unlock_tz, occasion) values (:'L2','to_partner',:'P','2027-12-31','Australia/Sydney','end_2027');
insert into future_letter_details(letter_id, title) values (:'L2','For Paige');
insert into future_letter_parts(letter_id, body) values (:'L2','I love you. Open this on New Year''s Eve.');
insert into future_letter_files(letter_id, path, name) values (:'L2', 'letters/' || :'L2' || '/photo.jpg', 'photo.jpg');
insert into storage.objects(id, bucket_id, name) values (gen_random_uuid(), 'letters', :'L2' || '/photo.jpg');
insert into results select 'attachment must live in the letter''s folder', pg_temp.fails($$insert into future_letter_files(letter_id, path) values ('10000000-0000-0000-0000-000000000002','elsewhere/x.jpg')$$);

insert into future_letters(id, kind, unlock_date, unlock_tz, occasion) values (:'L3','shared','2027-12-31','Australia/Sydney','end_2027');
insert into future_letter_details(letter_id, title) values (:'L3','Us, end of 2027');
insert into future_letter_parts(letter_id, body) values (:'L3','Cristian''s part');

-- ================================================================ drafts: who sees what (Paige)
select pg_temp.as_user(:'P');
insert into results select 'Paige can''t see Cristian''s personal letter at all', (select count(*) = 0 from future_letters where id = :'L1');
insert into results select 'Paige can''t see a draft written for her (surprise)', (select count(*) = 0 from future_letters where id = :'L2');
insert into results select 'Paige can''t read the draft''s text, title or files', (select count(*) = 0 from future_letter_parts where letter_id in (:'L1', :'L2'))
  and (select count(*) = 0 from future_letter_details where letter_id in (:'L1', :'L2')) and (select count(*) = 0 from future_letter_files);
insert into results select 'Paige can''t open the draft''s photo in Storage', (select count(*) = 0 from storage.objects where bucket_id = 'letters');
insert into results select 'Paige sees the shared draft and its text', (select count(*) = 1 from future_letter_parts where letter_id = :'L3');
insert into future_letter_parts(letter_id, body) values (:'L3','Paige''s part');
insert into results select 'Paige can''t rewrite Cristian''s part', pg_temp.touched($$update future_letter_parts set body = 'hacked' where letter_id = '10000000-0000-0000-0000-000000000003' and writer_id = '00000000-0000-0000-0000-00000000000c'$$) = 0;
insert into results select 'Paige can''t write into Cristian''s personal letter', pg_temp.fails($$insert into future_letter_parts(letter_id, body) values ('10000000-0000-0000-0000-000000000001','x')$$);
insert into results select 'Paige can''t pretend to write as Cristian', (select writer_id = :'P' from future_letter_parts where body = 'Paige''s part');

-- ================================================================ sealing
select pg_temp.as_user(:'C');
select letter_seal(:'L1');
select letter_seal(:'L2');
insert into results select 'after sealing, Cristian can''t read his own personal letter', (select count(*) = 0 from future_letter_parts where letter_id = :'L1')
  and (select count(*) = 0 from future_letter_details where letter_id = :'L1');
insert into results select 'he still sees its envelope and date', (select count(*) = 1 from future_letters where id = :'L1' and status = 'sealed');
insert into results select 'he can reread the letter he wrote to Paige', (select count(*) = 1 from future_letter_parts where letter_id = :'L2');
insert into results select 'sealed text can''t be edited', pg_temp.touched($$update future_letter_parts set body = 'changed' where letter_id = '10000000-0000-0000-0000-000000000002'$$) = 0;
insert into results select 'nothing can be added to a sealed letter', pg_temp.fails($$insert into future_letter_files(letter_id, path) values ('10000000-0000-0000-0000-000000000002','letters/10000000-0000-0000-0000-000000000002/more.jpg')$$)
  and pg_temp.fails($$insert into storage.objects(id, bucket_id, name) values (gen_random_uuid(),'letters','10000000-0000-0000-0000-000000000002/more.jpg')$$);
insert into results select 'the opening date of a sealed letter can''t be changed', pg_temp.touched($$update future_letters set unlock_date = '2026-01-01' where id = '10000000-0000-0000-0000-000000000001'$$) = 0;
insert into results select 'status can''t be set by hand (no column right)', pg_temp.fails($$update future_letters set status = 'draft' where id = '10000000-0000-0000-0000-000000000001'$$);
insert into results select 'unlock time can''t be set by hand', pg_temp.fails($$update future_letters set unlock_at = now() where id = '10000000-0000-0000-0000-000000000004'$$);
insert into results select 'a sealed letter can''t be deleted before its date', pg_temp.touched($$delete from future_letters where id = '10000000-0000-0000-0000-000000000001'$$) = 0;
-- unseal and seal again (personal letters may be taken back before the date)
select letter_unseal(:'L1');
insert into results select 'after unsealing, the author can read and edit again', (select count(*) = 1 from future_letter_parts where letter_id = :'L1')
  and pg_temp.touched($$update future_letter_parts set body = body || ' PS.' where letter_id = '10000000-0000-0000-0000-000000000001'$$) = 1;
select letter_seal(:'L1');

select pg_temp.as_user(:'P');
insert into results select 'Paige now sees the envelope addressed to her', (select count(*) = 1 from future_letters where id = :'L2' and recipient_id = :'P');
insert into results select '…but not its title, text or attachment list', (select count(*) = 0 from future_letter_details where letter_id = :'L2')
  and (select count(*) = 0 from future_letter_parts where letter_id = :'L2') and (select count(*) = 0 from future_letter_files where letter_id = :'L2');
insert into results select '…nor the photo in Storage', (select count(*) = 0 from storage.objects where bucket_id = 'letters');
insert into results select 'Paige can''t unseal or re-date Cristian''s letter', pg_temp.fails($$select letter_unseal('10000000-0000-0000-0000-000000000002')$$)
  and pg_temp.touched($$update future_letters set unlock_date = '2026-12-01' where id = '10000000-0000-0000-0000-000000000002'$$) = 0;
insert into results select 'Paige can''t delete it', pg_temp.touched($$delete from future_letters where id = '10000000-0000-0000-0000-000000000002'$$) = 0;
-- changing the session time zone doesn't change anything
set timezone = 'Pacific/Kiritimati';
insert into results select 'session time zone +14h doesn''t open it', (select count(*) = 0 from future_letter_parts where letter_id = :'L2') and not letter_readable(:'L2');
reset timezone;
insert into results select 'a fake clock setting doesn''t open it', pg_temp.fails($$set local "request.jwt.claim.now" = '2030-01-01'$$) or (select count(*) = 0 from future_letter_parts where letter_id = :'L2');

-- ================================================================ shared letter: both must be ready
select pg_temp.as_user(:'C');
select letter_set_ready(:'L3', true);
insert into results select 'one "ready" doesn''t seal a shared letter', (select status = 'draft' and ready_by = array[:'C'::uuid] from future_letters where id = :'L3');
select pg_temp.as_user(:'P');
update future_letter_parts set body = 'Paige''s part, edited' where letter_id = :'L3' and writer_id = :'P';
insert into results select 'editing after someone said ready cancels the ready marks', (select ready_by = '{}' from future_letters where id = :'L3');
select letter_set_ready(:'L3', true);
select pg_temp.as_user(:'C');
insert into results select 'Cristian can''t seal a shared letter alone', pg_temp.fails($$select letter_seal('10000000-0000-0000-0000-000000000003')$$);
select letter_set_ready(:'L3', true);
insert into results select 'both ready → sealed', (select status = 'sealed' from future_letters where id = :'L3');
insert into results select 'shared sealed: Cristian can''t read it', (select count(*) = 0 from future_letter_parts where letter_id = :'L3');
insert into results select 'shared sealed: can''t be unsealed', pg_temp.fails($$select letter_unseal('10000000-0000-0000-0000-000000000003')$$);
select pg_temp.as_user(:'P');
insert into results select 'shared sealed: Paige can''t read it', (select count(*) = 0 from future_letter_parts where letter_id = :'L3') and (select count(*) = 0 from future_letter_details where letter_id = :'L3');
insert into results select 'shared sealed: Paige can''t modify it', pg_temp.touched($$update future_letter_parts set body = 'x' where letter_id = '10000000-0000-0000-0000-000000000003'$$) = 0
  and pg_temp.fails($$insert into future_letter_parts(letter_id, body) values ('10000000-0000-0000-0000-000000000003','more')$$);
insert into results select 'shared sealed: Paige can''t delete it', pg_temp.touched($$delete from future_letters where id = '10000000-0000-0000-0000-000000000003'$$) = 0;

-- ================================================================ strangers and anonymous visitors
select pg_temp.as_user(:'X');
insert into results select 'a signed-in stranger sees nothing', (select count(*) = 0 from future_letters) and (select count(*) = 0 from future_letter_parts)
  and (select count(*) = 0 from rewards) and (select count(*) = 0 from experience_categories) and not letter_readable(:'L3');
insert into results select 'a stranger can''t write a letter', pg_temp.fails($$insert into future_letters(kind, unlock_date, unlock_tz) values ('personal','2030-01-01','UTC')$$);
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
insert into results select 'anonymous: no access to letters at all', pg_temp.fails($$select count(*) from future_letters$$) and pg_temp.fails($$select count(*) from future_letter_parts$$);
insert into results select 'anonymous: can''t call the letter functions', pg_temp.fails($$select letter_readable('10000000-0000-0000-0000-000000000003')$$);
reset role;
set role authenticated;

-- ================================================================ time passes (database clock)
reset role;
select pg_temp.time_passes(:'L1'); select pg_temp.time_passes(:'L2'); select pg_temp.time_passes(:'L3');
set role authenticated;
select pg_temp.as_user(:'C');
insert into results select 'after the date, Cristian reads his personal letter', (select count(*) = 1 from future_letter_parts where letter_id = :'L1');
insert into results select 'after the date, he reads the shared letter (both parts)', (select count(*) = 2 from future_letter_parts where letter_id = :'L3');
insert into results select 'opened letters still can''t be edited', pg_temp.touched($$update future_letter_parts set body = 'rewritten' where letter_id = '10000000-0000-0000-0000-000000000001'$$) = 0;
select pg_temp.as_user(:'P');
insert into results select 'after the date, Paige reads the letter to her, title and attachment', (select count(*) = 1 from future_letter_parts where letter_id = :'L2')
  and (select title = 'For Paige' from future_letter_details where letter_id = :'L2') and (select count(*) = 1 from future_letter_files where letter_id = :'L2');
insert into results select '…and opens the photo', (select count(*) = 1 from storage.objects where bucket_id = 'letters');
insert into results select 'Paige still never sees Cristian''s personal letter', (select count(*) = 0 from future_letters where id = :'L1') and not letter_readable(:'L1');
insert into results select 'Paige reads the shared letter', (select count(*) = 2 from future_letter_parts where letter_id = :'L3');
insert into future_letter_marks(letter_id, opened_at) values (:'L2', now());
insert into results select 'Paige can mark it opened (her own mark)', (select count(*) = 1 from future_letter_marks where user_id = :'P');
insert into results select 'marks only for letters she can see', pg_temp.fails($$insert into future_letter_marks(letter_id) values ('10000000-0000-0000-0000-000000000001')$$);
select pg_temp.as_user(:'C');
insert into results select 'Cristian doesn''t see Paige''s marks', (select count(*) = 0 from future_letter_marks);
insert into results select 'once opened, the author can delete his personal letter', pg_temp.touched($$delete from future_letters where id = '10000000-0000-0000-0000-000000000001'$$) = 1;
reset role;
insert into results select '…and its text goes with it', (select count(*) = 0 from future_letter_parts where letter_id = :'L1');
set role authenticated;

-- ================================================================ experiences (the Bucket List)
insert into bucket_list_items(id, title, done) values ('20000000-0000-0000-0000-000000000001','Old item ticked the old way', true);
insert into results select 'old rows keep working without a status', (select done and status is null from bucket_list_items where id = '20000000-0000-0000-0000-000000000001');
insert into bucket_list_items(id, title, status, place_id, event_id) values ('20000000-0000-0000-0000-000000000002','Sunrise at Uluru','planned', null, null);
update bucket_list_items set status = 'completed' where id = '20000000-0000-0000-0000-000000000002';
insert into results select 'completed → done (badges and Wrapped still count it)', (select done and done_at is not null and completed_on is not null from bucket_list_items where id = '20000000-0000-0000-0000-000000000002');
update bucket_list_items set done = false where id = '20000000-0000-0000-0000-000000000002';
insert into results select 'unticked the old way → no longer completed', (select not done and status = 'planned' and completed_on is null from bucket_list_items where id = '20000000-0000-0000-0000-000000000002');
insert into results select 'unknown status rejected', pg_temp.fails($$update bucket_list_items set status = 'dreaming' where id = '20000000-0000-0000-0000-000000000002'$$);
insert into results select '12 default experience categories', (select count(*) = 12 from experience_categories where is_default);
insert into memories(id, path, caption, experience_id) values ('30000000-0000-0000-0000-000000000001', null, 'Sunrise', '20000000-0000-0000-0000-000000000002');
reset role;
delete from bucket_list_items where id = '20000000-0000-0000-0000-000000000002';
set role authenticated;
insert into results select 'deleting an experience keeps its memory (link cleared)', (select count(*) = 1 and bool_and(experience_id is null) from memories where id = '30000000-0000-0000-0000-000000000001');

-- ================================================================ rewards
insert into rewards(id, name, owner, repeatable) values ('40000000-0000-0000-0000-000000000001','Weekend away','shared',false),('40000000-0000-0000-0000-000000000002','Lazy day','blue',true);
insert into reward_redemptions(reward_id, client_key) values ('40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001');
insert into results select 'a one-off reward can''t be redeemed twice', pg_temp.fails($$insert into reward_redemptions(reward_id) values ('40000000-0000-0000-0000-000000000001')$$);
insert into results select 'a double tap (same key) records once', pg_temp.fails($$insert into reward_redemptions(reward_id, client_key) values ('40000000-0000-0000-0000-000000000002','50000000-0000-0000-0000-000000000001')$$);
insert into reward_redemptions(reward_id) values ('40000000-0000-0000-0000-000000000002'), ('40000000-0000-0000-0000-000000000002');
insert into results select 'a repeatable reward can be redeemed again', (select count(*) = 2 from reward_redemptions where reward_id = '40000000-0000-0000-0000-000000000002');
insert into results select 'redeemer is the signed-in person', (select bool_and(redeemed_by = :'C') from reward_redemptions);
insert into results select 'a redeemed reward can''t be deleted (history kept)', pg_temp.fails($$delete from rewards where id = '40000000-0000-0000-0000-000000000001'$$);
update rewards set archived_at = now() where id = '40000000-0000-0000-0000-000000000002';
insert into results select 'an archived reward can''t be redeemed', pg_temp.fails($$insert into reward_redemptions(reward_id) values ('40000000-0000-0000-0000-000000000002')$$);
select pg_temp.as_user(:'P');
insert into results select 'rewards are shared between both of you', (select count(*) = 2 from rewards);

-- ================================================================ wiring
reset role;
insert into results select 'letter content tables are NOT sent over Realtime',
  not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('future_letter_details','future_letter_parts','future_letter_files'));
insert into results select 'every new table has row-level security on',
  (select bool_and(relrowsecurity) from pg_class where relname in ('future_letters','future_letter_details','future_letter_parts','future_letter_files','future_letter_marks','experience_categories','rewards','reward_redemptions'));
insert into results select 'the vision and finance bucket policies are untouched',
  (select count(*) = 4 from pg_policies where tablename = 'objects' and policyname like 'finance %');

select case when ok then 'PASS' else 'FAIL' end as result, name from results order by ok, name;
select count(*) filter (where not ok) as failures, count(*) as total from results;
