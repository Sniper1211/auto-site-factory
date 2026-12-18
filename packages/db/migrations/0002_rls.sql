-- Default-deny RLS & grants (PRD §8.4).
-- The admin API holds the only server-side connection and authenticates an admin
-- before it touches any table. Browser roles get no business-table privileges at all.
-- Supabase's service_role (with BYPASSRLS) is the only role granted access; on plain
-- PostgreSQL the connection owner retains implicit rights.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
end $$;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
revoke create on schema public from anon, authenticated;

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'workspaces','projects','keywords','opportunities','domains','pages',
    'evidences','jobs','agent_runs','audits','deployments','metrics',
    'project_events','api_idempotency','page_versions'
  ] loop
    execute format('alter table public.%I enable row level security', tbl);
  end loop;
end $$;

-- No permissive policies are created for anon/authenticated: default deny.
-- (If browser-direct reads are ever needed, add workspace-scoped policies plus
-- cross-workspace tests first — do NOT grant blanket SELECT.)
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

-- Documented invariants for append-only audit surface.
comment on table project_events is 'Append-only event log. Never delete; never updated by application code.';
comment on table agent_runs is 'Every model invocation: prompt id/version, model, input hash, cost, validation outcome.';
