-- Privacy and integrity checks for migration 011 (Our Finances). LOCAL test database only —
-- never production. Simulates Cristian, Paige, a stranger and an anonymous visitor.
\set ON_ERROR_STOP on
\set QUIET on
insert into public.allowed_members(email, display_name, theme) values ('c@test.local','Cristian','blue'),('p@test.local','Paige','green') on conflict do nothing;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-00000000000c','c@test.local'),('00000000-0000-0000-0000-00000000000a','p@test.local') on conflict do nothing;
insert into public.profiles(id, email, display_name, theme) values ('00000000-0000-0000-0000-00000000000c','c@test.local','Cristian','blue'),('00000000-0000-0000-0000-00000000000a','p@test.local','Paige','green') on conflict do nothing;
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create temp table results(name text, ok boolean);
grant all on results to authenticated;
grant usage on schema storage to authenticated;  -- (as on Supabase)
grant select, insert, update, delete on storage.objects to authenticated;
-- helper: does a statement fail?
create or replace function pg_temp.fails(sql text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then return true; end;
  return false;
end $$;
grant execute on function pg_temp.fails(text) to authenticated;
\set C '00000000-0000-0000-0000-00000000000c'
\set P '00000000-0000-0000-0000-00000000000a'

set role authenticated;
-- ================================================================ Cristian's data
select pg_temp.as_user(:'C');
insert into fin_accounts(id, visibility, name, kind, currency, initial_balance) values
  ('a0000000-0000-0000-0000-0000000000c1','personal','C current','current','EUR',1000),
  ('a0000000-0000-0000-0000-0000000000c2','personal','C savings','savings','EUR',0),
  ('a0000000-0000-0000-0000-000000000051','shared','Joint','shared','EUR',0);
-- owner can't be faked: he sends Paige as owner, the row is still his
insert into fin_accounts(id, visibility, owner_id, name, currency) values ('a0000000-0000-0000-0000-0000000000c3','personal',:'P','Sneaky','EUR');
insert into results select 'owner forced to the creator', (select owner_id = :'C' from fin_accounts where id='a0000000-0000-0000-0000-0000000000c3');
insert into fin_transactions(id, visibility, kind, direction, title, amount, currency, date, account_id, category_id) values
  ('e0000000-0000-0000-0000-0000000000c1','personal','expense','out','Therapy',80,'EUR','2027-03-01','a0000000-0000-0000-0000-0000000000c1',(select id from fin_categories where name='Health')),
  ('e0000000-0000-0000-0000-000000000051','shared','expense','out','Rent',1200,'EUR','2027-03-01','a0000000-0000-0000-0000-000000000051',(select id from fin_categories where name='Housing'));
insert into fin_categories(id, visibility, kind, name) values ('c0000000-0000-0000-0000-0000000000c1','personal','expense','Secret hobby');
insert into fin_goals(id, visibility, name, target_amount, currency) values ('9a000000-0000-0000-0000-0000000000c1','personal','C laptop',2000,'EUR'),('9a000000-0000-0000-0000-000000000051','shared','Japan trip',6000,'EUR');
insert into fin_goal_entries(goal_id, kind, amount, date) values ('9a000000-0000-0000-0000-0000000000c1','contribution',300,'2027-03-02'),('9a000000-0000-0000-0000-000000000051','contribution',500,'2027-03-02');
insert into fin_budgets(id, visibility, name, amount, currency, start_date) values ('b0000000-0000-0000-0000-0000000000c1','personal','C fun',200,'EUR','2027-01-01');
insert into fin_budget_amounts(budget_id, effective_from, amount) values ('b0000000-0000-0000-0000-0000000000c1','2027-03-01',250);
insert into fin_recurring(id, visibility, name, amount, currency, account_id, start_date) values ('d0000000-0000-0000-0000-0000000000c1','personal','C gym',40,'EUR','a0000000-0000-0000-0000-0000000000c1','2027-01-05');
insert into fin_scenarios(visibility, name, params) values ('personal','C what if','{"monthly":500}');

-- transfer: personal → shared account, both legs in one statement
insert into fin_transactions(visibility, kind, direction, title, amount, currency, date, account_id, transfer_id, counterparty_label) values
  ('personal','transfer','out','To joint',500,'EUR','2027-03-03','a0000000-0000-0000-0000-0000000000c1','f0000000-0000-0000-0000-000000000001','Joint'),
  ('shared','transfer','in','From Cristian',500,'EUR','2027-03-03','a0000000-0000-0000-0000-000000000051','f0000000-0000-0000-0000-000000000001','Cristian');
insert into results select 'transfer with two legs saved', (select count(*) = 2 from fin_transactions where transfer_id = 'f0000000-0000-0000-0000-000000000001');

-- ---------------------------------------------------------------- integrity rules (as Cristian)
insert into results select 'shared movement on a personal account rejected', pg_temp.fails($$insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id) values ('shared','expense','out','x',1,'EUR','2027-03-01','a0000000-0000-0000-0000-0000000000c1')$$);
insert into results select 'personal movement on a shared account rejected', pg_temp.fails($$insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id) values ('personal','expense','out','x',1,'EUR','2027-03-01','a0000000-0000-0000-0000-000000000051')$$);
insert into results select 'currency must match the account', pg_temp.fails($$insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id) values ('personal','expense','out','x',1,'AUD','2027-03-01','a0000000-0000-0000-0000-0000000000c1')$$);
insert into results select 'amounts must be positive', pg_temp.fails($$insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id) values ('personal','expense','out','x',-5,'EUR','2027-03-01','a0000000-0000-0000-0000-0000000000c1')$$);
insert into results select 'expense must go out', pg_temp.fails($$insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id) values ('personal','expense','in','x',5,'EUR','2027-03-01','a0000000-0000-0000-0000-0000000000c1')$$);
insert into results select 'one-legged transfer rejected', pg_temp.fails($$insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id,transfer_id) values ('personal','transfer','out','x',5,'EUR','2027-03-01','a0000000-0000-0000-0000-0000000000c1','f0000000-0000-0000-0000-000000000009'); set constraints all immediate$$);
set constraints all deferred;
insert into results select 'partial refund accepted', not pg_temp.fails($$insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id,refund_of) values ('personal','refund','in','Refund part',30,'EUR','2027-03-05','a0000000-0000-0000-0000-0000000000c1','e0000000-0000-0000-0000-0000000000c1')$$);
insert into results select 'refunds can''t exceed the expense', pg_temp.fails($$insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id,refund_of) values ('personal','refund','in','Too much',60,'EUR','2027-03-06','a0000000-0000-0000-0000-0000000000c1','e0000000-0000-0000-0000-0000000000c1')$$);
insert into results select 'refund must point to an expense', pg_temp.fails($$insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id,refund_of) values ('personal','refund','in','x',1,'EUR','2027-03-06','a0000000-0000-0000-0000-0000000000c1',(select id from fin_transactions where kind='transfer' and direction='out' limit 1))$$);
insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id,recurring_id,occurrence_date) values ('personal','expense','out','Gym',40,'EUR','2027-03-05','a0000000-0000-0000-0000-0000000000c1','d0000000-0000-0000-0000-0000000000c1','2027-03-05');
insert into results select 'recurring payment recorded only once per date', pg_temp.fails($$insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id,recurring_id,occurrence_date) values ('personal','expense','out','Gym',40,'EUR','2027-03-05','a0000000-0000-0000-0000-0000000000c1','d0000000-0000-0000-0000-0000000000c1','2027-03-05')$$);
insert into results select 'account with movements can''t be deleted', pg_temp.fails($$delete from fin_accounts where id='a0000000-0000-0000-0000-0000000000c1'$$);
insert into results select 'goal with history can''t be deleted', pg_temp.fails($$delete from fin_goals where id='9a000000-0000-0000-0000-0000000000c1'$$);
insert into results select 'shared goal can''t use a personal movement', pg_temp.fails($$insert into fin_goal_entries(goal_id,kind,amount,date,transaction_id) values ('9a000000-0000-0000-0000-000000000051','contribution',1,'2027-03-02','e0000000-0000-0000-0000-0000000000c1')$$);
update fin_transactions set owner_id = :'P' where id = 'e0000000-0000-0000-0000-0000000000c1';
insert into results select 'owner can''t be changed', (select owner_id = :'C' from fin_transactions where id='e0000000-0000-0000-0000-0000000000c1');
-- split of his personal dinner
insert into fin_transactions(id, visibility, kind, direction, title, amount, currency, date, account_id, category_id) values
  ('e0000000-0000-0000-0000-0000000000c9','personal','expense','out','Dinner at Rosa',100,'EUR','2027-03-07','a0000000-0000-0000-0000-0000000000c1',(select id from fin_categories where name='Restaurants'));
insert into fin_splits(id, title, date, total, currency, category_id, paid_by, other_user, payer_share, other_share, method, transaction_id) values
  ('50000000-0000-0000-0000-000000000001','Dinner at Rosa','2027-03-07',100,'EUR',(select id from fin_categories where name='Restaurants'),:'C',:'P',60,40,'amount','e0000000-0000-0000-0000-0000000000c9');
insert into results select 'split shares must add up', pg_temp.fails($$insert into fin_splits(title,date,total,currency,paid_by,other_user,payer_share,other_share) values ('x','2027-03-07',100,'EUR','00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-00000000000a',60,30)$$);
insert into results select 'split must match its expense', pg_temp.fails($$insert into fin_splits(title,date,total,currency,paid_by,other_user,payer_share,other_share,transaction_id) values ('x','2027-03-07',90,'EUR','00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-00000000000a',45,45,'e0000000-0000-0000-0000-0000000000c1')$$);
insert into results select 'split can''t use a personal category', pg_temp.fails($$insert into fin_splits(title,date,total,currency,paid_by,other_user,payer_share,other_share,category_id) values ('x','2027-03-07',10,'EUR','00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-00000000000a',5,5,'c0000000-0000-0000-0000-0000000000c1')$$);
-- receipts
insert into storage.objects(bucket_id, name) values ('finance', 'personal/00000000-0000-0000-0000-00000000000c/2027-03/receipt.jpg'), ('finance', 'shared/2027-03/rent.pdf');
insert into results select 'C uploads into someone else''s folder: rejected', pg_temp.fails($$insert into storage.objects(bucket_id, name) values ('finance', 'personal/00000000-0000-0000-0000-00000000000a/x.jpg')$$);
insert into results select 'C uploads outside personal/ and shared/: rejected', pg_temp.fails($$insert into storage.objects(bucket_id, name) values ('finance', 'other/x.jpg')$$);
insert into results select 'C sees his receipts', (select count(*) = 2 from storage.objects where bucket_id = 'finance');

-- ================================================================ Paige
select pg_temp.as_user(:'P');
insert into results select 'P can''t see C personal accounts', (select count(*) = 1 from fin_accounts);   -- only Joint
insert into results select 'P can''t see C personal movements', (select count(*) from fin_transactions where visibility = 'personal') = 0;
insert into results select 'P sees shared movements (rent + transfer in)', (select count(*) = 2 from fin_transactions);
insert into results select 'P sees the transfer leg, labelled', (select counterparty_label = 'Cristian' from fin_transactions where kind = 'transfer');
insert into results select 'P can''t see C personal goal, budget, recurring, scenario, category', (select count(*) from fin_goals) = 1 and (select count(*) from fin_budgets) = 0 and (select count(*) from fin_recurring) = 0 and (select count(*) from fin_scenarios) = 0 and (select count(*) from fin_categories where visibility = 'personal') = 0;
insert into results select 'P can''t see C personal goal entries or budget amounts', (select count(*) from fin_goal_entries) = 1 and (select count(*) from fin_budget_amounts) = 0;
insert into results select 'P sees the split, not the account behind it', (select count(*) = 1 from fin_splits) and (select count(*) from fin_transactions where id = 'e0000000-0000-0000-0000-0000000000c9') = 0;
insert into results select 'P can''t use C personal account', pg_temp.fails($$insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id) values ('personal','expense','out','x',1,'EUR','2027-03-01','a0000000-0000-0000-0000-0000000000c1')$$);
insert into results select 'P can''t point a shared record at C personal goal', pg_temp.fails($$insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id,goal_id) values ('shared','expense','out','x',1,'EUR','2027-03-01','a0000000-0000-0000-0000-000000000051','9a000000-0000-0000-0000-0000000000c1')$$);
insert into results select 'P can''t use C personal category', pg_temp.fails($$insert into fin_transactions(visibility,kind,direction,title,amount,currency,date,account_id,category_id) values ('shared','expense','out','x',1,'EUR','2027-03-01','a0000000-0000-0000-0000-000000000051','c0000000-0000-0000-0000-0000000000c1')$$);
insert into results select 'P can''t split C personal expense', pg_temp.fails($$insert into fin_splits(title,date,total,currency,paid_by,other_user,payer_share,other_share,transaction_id) values ('x','2027-03-07',100,'EUR','00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-00000000000a',50,50,'e0000000-0000-0000-0000-0000000000c9')$$);
with u as (update fin_transactions set title = 'hacked' where id = 'e0000000-0000-0000-0000-0000000000c1' returning 1) insert into results select 'P can''t change C personal movement', count(*) = 0 from u;
with u as (delete from fin_goals where id = '9a000000-0000-0000-0000-0000000000c1' returning 1) insert into results select 'P can''t delete C personal goal', count(*) = 0 from u;
with u as (update fin_transactions set title = 'Rent (March)' where id = 'e0000000-0000-0000-0000-000000000051' returning 1) insert into results select 'P edits shared movements', count(*) = 1 from u;
insert into results select 'P can''t delete half of a transfer', pg_temp.fails($$delete from fin_transactions where kind = 'transfer'; set constraints all immediate$$);
set constraints all deferred;
-- her own personal things
insert into fin_accounts(id, visibility, name, currency) values ('a0000000-0000-0000-0000-0000000000a1','personal','P bank','AUD');
insert into fin_transactions(id, visibility, kind, direction, title, amount, currency, date, account_id) values ('e0000000-0000-0000-0000-0000000000a1','personal','settlement','out','Paid Cristian',40,'AUD','2027-03-08','a0000000-0000-0000-0000-0000000000a1');
insert into fin_settlements(from_user, to_user, amount, currency, date, from_tx) values (:'P', :'C', 40, 'EUR', '2027-03-08', 'e0000000-0000-0000-0000-0000000000a1');
insert into results select 'settlement saved with her own movement', (select count(*) = 1 from fin_settlements);
insert into results select 'settlement can''t claim someone else''s movement', pg_temp.fails($$insert into fin_settlements(from_user,to_user,amount,currency,date,from_tx) values ('00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-00000000000a',1,'EUR','2027-03-08','e0000000-0000-0000-0000-0000000000a1')$$);
-- receipts
insert into results select 'P sees only shared receipts', (select count(*) = 1 from storage.objects where bucket_id = 'finance') and (select name from storage.objects where bucket_id = 'finance') like 'shared/%';
with u as (delete from storage.objects where name like 'personal/%' returning 1) insert into results select 'P can''t delete C receipts', count(*) = 0 from u;
insert into storage.objects(bucket_id, name) values ('finance', 'personal/00000000-0000-0000-0000-00000000000a/x.jpg');
insert into results select 'P uploads into her own folder', (select count(*) = 2 from storage.objects where bucket_id = 'finance');
-- exchange rates
insert into fin_fx_rates(date, base, quote, rate, source) values ('2027-03-01','EUR','AUD',1.65,'frankfurter'), ('2027-03-01','EUR','AUD',1.66,'manual');
insert into results select 'rates are never rewritten (no update)', pg_temp.fails($$update fin_fx_rates set rate = 2$$);
with u as (delete from fin_fx_rates where source = 'frankfurter' returning 1) insert into results select 'downloaded rates can''t be deleted', count(*) = 0 from u;
with u as (delete from fin_fx_rates where source = 'manual' returning 1) insert into results select 'manual rates can be deleted', count(*) = 1 from u;
-- activity log never involved; vision bucket untouched
reset role;
insert into results select 'vision bucket policies unchanged (4)', (select count(*) = 4 from pg_policies where tablename = 'objects' and policyname like 'members % images');

-- ================================================================ stranger / anon
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ff');
insert into results select 'stranger sees nothing', (select count(*) from fin_accounts) + (select count(*) from fin_transactions) + (select count(*) from fin_splits) + (select count(*) from fin_categories) + (select count(*) from fin_fx_rates) + (select count(*) from storage.objects where bucket_id = 'finance') = 0;
insert into results select 'stranger can''t write', pg_temp.fails($$insert into fin_accounts(visibility,name,currency) values ('shared','spam','EUR')$$) and pg_temp.fails($$insert into storage.objects(bucket_id, name) values ('finance', 'shared/x.jpg')$$);
reset role;
insert into results select 'anon has no access', not has_table_privilege('anon','fin_transactions','select') and not has_table_privilege('anon','fin_accounts','select') and not has_table_privilege('anon','fin_splits','insert');
insert into results select 'RLS on for all 13 tables', count(*) = 13 from pg_class where relname like 'fin\_%' and relkind = 'r' and relrowsecurity;
select case when ok then 'PASS' else 'FAIL' end as result, name from results;
select count(*) filter (where not ok) as failures, count(*) as total from results;
