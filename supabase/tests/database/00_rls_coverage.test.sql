-- Fails if any table in the app schema lacks RLS, FORCE RLS, a policy, or grants anything to anon.
begin;
create extension if not exists pgtap with schema extensions;
select plan(3);

select is_empty(
  $$ select table_name, problem from app.rls_gaps() $$,
  'every app table has RLS enabled, forced, at least one policy, and no anon grants'
);

select ok(
  (select count(*) from pg_catalog.pg_tables where schemaname = 'app') >= 4,
  'app schema has the expected foundation tables'
);

select is_empty(
  $$ select p.proname from pg_catalog.pg_proc p
     join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.prosecdef
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%') $$,
  'every security definer function pins its search_path'
);

select * from finish();
rollback;
