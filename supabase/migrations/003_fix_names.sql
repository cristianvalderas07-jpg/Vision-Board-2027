-- ============================================================================
-- 003 — Correct the display names: blue = Cristian, green = Paige.
--
-- SAFE TO RUN ON A LIVE DATABASE:
--   • only UPDATEs names — no accounts, passwords, goals or photos are touched
--   • matches by board colour (theme), so you don't need to type any e-mail
--   • can be run more than once
-- ============================================================================

update public.allowed_members set display_name = 'Cristian' where theme = 'blue'  and display_name is distinct from 'Cristian';
update public.allowed_members set display_name = 'Paige'    where theme = 'green' and display_name is distinct from 'Paige';

update public.profiles set display_name = 'Cristian' where theme = 'blue'  and display_name is distinct from 'Cristian';
update public.profiles set display_name = 'Paige'    where theme = 'green' and display_name is distinct from 'Paige';

-- Board titles are shown per viewer in the app ("My Vision" / "Cristian's Vision"),
-- but keep the stored titles sensible too:
update public.boards set title = 'Cristian''s Vision' where theme = 'blue'  and title = 'My Vision';
update public.boards set title = 'Paige''s Vision'    where theme = 'green' and title is distinct from 'Paige''s Vision';

-- ---------------------------------------------------------------------------
-- OPTIONAL: if the e-mail addresses in allowed_members are still the example
-- placeholders, replace them with your real ones (uncomment and edit).
-- Only do this BEFORE creating the accounts, or make sure the address matches
-- the one you sign in with.
-- ---------------------------------------------------------------------------
-- update public.allowed_members set email = 'CRISTIAN-REAL-EMAIL@example.com' where theme = 'blue';
-- update public.allowed_members set email = 'PAIGE-REAL-EMAIL@example.com'    where theme = 'green';

-- Check the result:
select theme, display_name, email from public.profiles order by theme;
