-- RLS and integrity checks for migration 010 (Our Kitchen), run against a LOCAL
-- test database only (never production). Simulates both members, a stranger and anon.
\set ON_ERROR_STOP on
\set QUIET on
insert into public.allowed_members(email, display_name, theme) values ('c@test.local','Cristian','blue'),('p@test.local','Paige','green') on conflict do nothing;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-00000000000c','c@test.local'),('00000000-0000-0000-0000-00000000000a','p@test.local') on conflict do nothing;
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create temp table results(name text, ok boolean);
grant all on results to authenticated;

set role authenticated;
-- ---- Cristian creates a recipe, plans it, makes a list and stocks the pantry
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into ingredients(id,name,name_key) values ('30000000-0000-0000-0000-000000000001','Pasta','pasta'),('30000000-0000-0000-0000-000000000002','Cheese','cheese');
insert into recipes(id,title,servings) values ('31000000-0000-0000-0000-000000000001','Pasta bake',2);
insert into recipe_ingredients(recipe_id,ingredient_id,name,quantity,unit) values
 ('31000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','pasta',200,'g'),
 ('31000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','cheese',100,'g');
insert into planned_meals(id,meal_date,slot,recipe_id,servings,snapshot) values
 ('32000000-0000-0000-0000-000000000001','2027-01-04','dinner','31000000-0000-0000-0000-000000000001',4,'{"title":"Pasta bake","servings":2,"ingredients":[]}');
insert into shopping_lists(id,name) values ('33000000-0000-0000-0000-000000000001','Week 1');
insert into shopping_items(id,list_id,name,quantity,unit,source) values ('34000000-0000-0000-0000-000000000001','33000000-0000-0000-0000-000000000001','Milk',1,'l','manual');
insert into pantry_items(id,ingredient_id,name,quantity,unit) values ('35000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','Pasta',300,'g');
insert into pantry_movements(pantry_item_id,name,change,unit,reason) values ('35000000-0000-0000-0000-000000000001','Pasta',300,'g','manual');
insert into results select 'C sees default categories (10+10)', count(*)=20 from kitchen_categories;

-- ---- Paige collaborates on everything
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into results select 'P sees C recipe', count(*)=1 from recipes;
insert into results select 'P sees C recipe lines', count(*)=2 from recipe_ingredients;
insert into results select 'P sees planned meal', count(*)=1 from planned_meals;
with u as (update recipes set title='Pasta bake!' where id='31000000-0000-0000-0000-000000000001' returning 1) insert into results select 'P edits C recipe', count(*)=1 from u;
with u as (update shopping_items set purchased=true where id='34000000-0000-0000-0000-000000000001' returning 1) insert into results select 'P ticks C shopping item', count(*)=1 from u;
with u as (update pantry_items set quantity=250 where id='35000000-0000-0000-0000-000000000001' returning 1) insert into results select 'P updates pantry', count(*)=1 from u;
insert into kitchen_categories(kind,name) values ('shop','Pharmacy');
insert into results select 'P adds a category', count(*)=1 from kitchen_categories where name='Pharmacy';

-- ---- constraints
do $$ begin
  begin update pantry_items set quantity=-1 where id='35000000-0000-0000-0000-000000000001'; insert into results values ('pantry never negative', false);
  exception when others then insert into results values ('pantry never negative', true); end;
  begin insert into ingredients(name,name_key) values ('pasta','pasta'); insert into results values ('ingredient identity unique', false);
  exception when others then insert into results values ('ingredient identity unique', true); end;
  begin insert into planned_meals(meal_date,slot,servings) values ('2027-01-05','dinner',0); insert into results values ('servings > 0', false);
  exception when others then insert into results values ('servings > 0', true); end;
  begin insert into planned_meals(meal_date,slot) values ('2027-01-05','brunch'); insert into results values ('slot checked', false);
  exception when others then insert into results values ('slot checked', true); end;
  begin insert into kitchen_categories(kind,name) values ('shop','frozen'); insert into results values ('category names unique per kind', false);
  exception when others then insert into results values ('category names unique per kind', true); end;
  begin insert into recipes(title,steps) values ('x','{"a":1}'); insert into results values ('steps must be a list', false);
  exception when others then insert into results values ('steps must be a list', true); end;
end $$;

-- ---- history survives deletes
delete from recipes where id='31000000-0000-0000-0000-000000000001';
insert into results select 'recipe delete keeps meal + snapshot', (select recipe_id is null and snapshot->>'title' = 'Pasta bake' from planned_meals where id='32000000-0000-0000-0000-000000000001');
insert into results select 'recipe delete removes its lines', count(*)=0 from recipe_ingredients;
delete from ingredients where id='30000000-0000-0000-0000-000000000001';
insert into results select 'ingredient delete keeps pantry item', (select ingredient_id is null and name='Pasta' from pantry_items where id='35000000-0000-0000-0000-000000000001');
delete from pantry_items where id='35000000-0000-0000-0000-000000000001';
insert into results select 'pantry delete keeps movement log', (select count(*)=1 and bool_and(pantry_item_id is null) from pantry_movements);
delete from shopping_lists where id='33000000-0000-0000-0000-000000000001';
insert into results select 'list delete removes its items', count(*)=0 from shopping_items;

-- ---- links to calendar and map never cascade into them
reset role;
insert into calendar_events(id,title,starts_at,ends_at,owner) values ('10000000-0000-0000-0000-000000000009','Dinner',now(),now()+interval '1h','shared');
insert into map_places(id,name,lat,lng) values ('20000000-0000-0000-0000-000000000009','Trattoria',-33.87,151.21);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
insert into planned_meals(id,meal_date,slot,kind,title,place_id,calendar_event_id) values
 ('32000000-0000-0000-0000-000000000002','2027-01-08','dinner','eat_out','Trattoria','20000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000009');
do $$ begin
  begin insert into planned_meals(meal_date,slot,kind,calendar_event_id) values ('2027-01-09','dinner','custom','10000000-0000-0000-0000-000000000009');
        insert into results values ('one meal per calendar event', false);
  exception when others then insert into results values ('one meal per calendar event', true); end;
end $$;
delete from planned_meals where id='32000000-0000-0000-0000-000000000002';
insert into results select 'meal delete keeps event and place', (select count(*) from calendar_events where id='10000000-0000-0000-0000-000000000009')=1 and (select count(*) from map_places where id='20000000-0000-0000-0000-000000000009')=1;
insert into planned_meals(id,meal_date,slot,kind,title,place_id,calendar_event_id) values
 ('32000000-0000-0000-0000-000000000003','2027-01-08','dinner','eat_out','Trattoria','20000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000009');
delete from calendar_events where id='10000000-0000-0000-0000-000000000009';
delete from map_places where id='20000000-0000-0000-0000-000000000009';
insert into results select 'event/place delete keeps meal', (select calendar_event_id is null and place_id is null and title='Trattoria' from planned_meals where id='32000000-0000-0000-0000-000000000003');

-- ---- stranger / anon
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ff');
insert into results select 'stranger sees nothing', (select count(*) from planned_meals)+(select count(*) from kitchen_categories)+(select count(*) from pantry_movements)+(select count(*) from ingredients)=0;
do $$ begin
  begin insert into recipes(title) values ('spam'); insert into results values ('stranger cannot write', false);
  exception when others then insert into results values ('stranger cannot write', true); end;
end $$;
reset role;
insert into results select 'anon has no table access', not has_table_privilege('anon','recipes','select') and not has_table_privilege('anon','pantry_items','select') and not has_table_privilege('anon','shopping_items','insert');
insert into results select 'RLS on for all 9 tables', count(*)=9 from pg_class where relname in ('kitchen_categories','ingredients','recipes','recipe_ingredients','planned_meals','shopping_lists','pantry_items','shopping_items','pantry_movements') and relrowsecurity;
select case when ok then 'PASS' else 'FAIL' end as result, name from results;
select count(*) filter (where not ok) as failures from results;
