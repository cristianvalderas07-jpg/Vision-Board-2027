-- ============================================================================
-- 007 — Let the server-side Spotify function read and write the app's tables.
-- Newer Supabase projects no longer auto-grant table access to `service_role`
-- (the role Edge Functions use). Without this, the `spotify` function cannot
-- read `profiles` and answers "This vision board is private."
-- service_role is only ever used on the server (never in the website code).
-- Only adds permissions: nothing is deleted or changed. Safe to run more than once.
-- ============================================================================

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Tables created by later migrations get the same access automatically
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;
