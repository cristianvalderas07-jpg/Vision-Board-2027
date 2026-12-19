-- ============================================================================
-- 005 — Give signed-in users access to the app's tables.
-- Newer Supabase projects no longer auto-grant table access to the API roles.
-- Row Level Security still decides WHO can see/change rows (only Cristian and
-- Paige), so this does not open anything to strangers.
-- Only adds permissions: nothing is deleted. Safe to run more than once.
-- ============================================================================

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.is_member() to authenticated;

-- Tables created by later migrations get the same access automatically
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;

-- Nobody who isn't signed in gets any access
revoke all on all tables in schema public from anon;
