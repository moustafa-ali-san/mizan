-- Security self-checks used by CI and pgTAP.
-- Lists every table in the app schema that is missing RLS, FORCE RLS or at least one policy.

create or replace function app.rls_gaps()
returns table (table_name text, problem text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.relname::text, 'rls_disabled'
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'app' and c.relkind in ('r', 'p') and not c.relrowsecurity
  union all
  select c.relname::text, 'rls_not_forced'
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'app' and c.relkind in ('r', 'p') and not c.relforcerowsecurity
  union all
  select c.relname::text, 'no_policies'
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'app' and c.relkind in ('r', 'p')
    and not exists (select 1 from pg_catalog.pg_policies p where p.schemaname = 'app' and p.tablename = c.relname)
  union all
  select t.table_name::text, 'anon_has_privilege'
  from information_schema.role_table_grants t
  where t.table_schema = 'app' and t.grantee = 'anon'
  order by 1, 2;
$$;
revoke all on function app.rls_gaps() from public, anon, authenticated;
grant execute on function app.rls_gaps() to service_role;
