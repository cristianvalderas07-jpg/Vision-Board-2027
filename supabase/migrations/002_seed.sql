-- ============================================================================
-- VISION BOARD 2027 — starting data
-- 1. EDIT the two e-mail addresses and names below.
-- 2. Run this file in Supabase → SQL Editor.
-- 3. Then create the two users in Authentication → Users → "Add user".
-- ============================================================================

insert into public.allowed_members (email, display_name, theme) values
  ('cristian@example.com', 'Cristian', 'blue'),   -- ← Cristian (blue board): put Cristian's real e-mail here
  ('paige@example.com',    'Paige',    'green')   -- ← Paige (green board): put Paige's real e-mail here
on conflict (email) do update set display_name = excluded.display_name, theme = excluded.theme;

-- The three boards
insert into public.boards (theme, title, tagline) values
  ('blue',   'Cristian''s Vision', 'Ambition, football and a life in Australia'),
  ('green',  'Paige''s Vision', 'Growing, learning and blooming'),
  ('shared', 'Our Vision',   'The life we are building together')
on conflict (theme) do nothing;

-- Default categories per board
with b as (select id, theme from public.boards),
c(theme, name, position) as (values
  ('blue','Career & Work',1),('blue','Money & Savings',2),('blue','Fitness & Health',3),
  ('blue','Football & Hobbies',4),('blue','Travel & Adventures',5),('blue','Personal Development',6),
  ('blue','Life in Australia',7),('blue','Lifestyle',8),
  ('green','Education & Psychology',1),('green','Career',2),('green','Health & Wellbeing',3),
  ('green','Personal Growth',4),('green','Travel',5),('green','Hobbies & Creativity',6),
  ('green','Money & Savings',7),('green','Lifestyle',8),
  ('shared','Our Home',1),('shared','Travel Together',2),('shared','Experiences',3),
  ('shared','Relationship',4),('shared','Financial Goals',5),('shared','Everyday Life',6),
  ('shared','Adventures',7),('shared','Future Plans',8)
)
insert into public.categories (board_id, name, position)
select b.id, c.name, c.position from c join b on b.theme = c.theme
on conflict (board_id, name) do nothing;

-- A few quotes to start the rotation (add your own in the app)
insert into public.quotes (text, author)
select * from (values
  ('Dream it. Plan it. Live it.', null),
  ('A year of new beginnings, big dreams and building a life together.', null),
  ('Build the life you keep daydreaming about.', null),
  ('Small steps every day.', null)
) as q(text, author)
where not exists (select 1 from public.quotes);
