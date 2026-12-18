-- Auto Site Factory — MVP baseline schema
-- PostgreSQL 15+ (Supabase PostgreSQL / PGlite). All timestamps are timestamptz (UTC).
-- NOTE: every business table carries workspace_id for future isolation (PRD §8.1),
-- including child tables that the illustrative baseline SQL omitted.

create type project_status as enum (
  'draft','researching','scored','shortlisted','spec_ready','generating',
  'auditing','blocked','preview_ready','release_ready','deployed',
  'monitoring','maintenance','failed','paused','archived'
);
create type site_type as enum ('tool','calculator','directory','comparison','content');
create type job_status as enum ('queued','running','retry_wait','succeeded','failed','cancelled');
create type audit_decision as enum ('pass','pass_with_warnings','needs_human_review','block');
create type risk_level as enum ('low','medium','high','critical');

create or replace function asf_touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create table workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  name text not null,
  slug text not null,
  status project_status not null default 'draft',
  site_type site_type not null,
  primary_locale text not null default 'en',
  supported_locales text[] not null default array['en']::text[],
  target_countries text[] not null default array[]::text[],
  primary_keyword text,
  domain_primary text,
  repo_path text,
  vercel_project_id text,
  production_url text,
  framework text not null default 'astro',
  risk_profile risk_level not null default 'low',
  value_proposition text,
  brief jsonb not null default '{}'::jsonb,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id, slug),
  constraint projects_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);
create index projects_status_idx on projects(status);
create index projects_workspace_idx on projects(workspace_id, created_at desc);
create trigger projects_touch_updated_at before update on projects
  for each row execute function asf_touch_updated_at();

create table keywords (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  keyword text not null,
  normalized_keyword text not null,
  locale text not null,
  country text not null,
  intent text,
  volume integer,
  cpc numeric(12,4),
  difficulty numeric(6,2),
  provider text,
  provider_record_id text,
  metrics_as_of date,
  serp_snapshot jsonb not null default '{}'::jsonb,
  evidence jsonb not null default '[]'::jsonb,
  confidence numeric(5,2),
  created_at timestamptz not null default now(),
  unique(workspace_id, normalized_keyword, locale, country),
  constraint keywords_volume_nonnegative check (volume is null or volume >= 0)
);
create index keywords_keyword_fts_idx on keywords using gin (to_tsvector('simple', keyword));
create index keywords_workspace_idx on keywords(workspace_id, created_at desc);

create table opportunities (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  keyword_id uuid not null references keywords(id) on delete restrict,
  decision text not null check (decision in ('shortlist','hold','reject','insufficient_data')),
  score numeric(5,2),
  subscores jsonb not null default '{}'::jsonb,
  rationale text,
  business_model jsonb not null default '[]'::jsonb,
  build_scope jsonb not null default '{}'::jsonb,
  risk_flags jsonb not null default '[]'::jsonb,
  missing_data jsonb not null default '[]'::jsonb,
  created_project_id uuid references projects(id) on delete set null,
  evaluated_at timestamptz not null default now()
);
create index opportunities_decision_score_idx on opportunities(decision, score desc);
create index opportunities_workspace_idx on opportunities(workspace_id, evaluated_at desc);

create table domains (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  project_id uuid not null references projects(id) on delete cascade,
  hostname text not null unique,
  role text not null default 'primary' check (role in ('primary','redirect','preview')),
  registrar text,
  dns_provider text,
  verification_status text not null default 'pending',
  tls_status text not null default 'pending',
  dns_instructions jsonb not null default '{}'::jsonb,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create table pages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  project_id uuid not null references projects(id) on delete cascade,
  slug text not null,
  page_type text not null,
  locale text not null,
  title text,
  meta_description text,
  h1 text,
  canonical_url text,
  indexing_policy text not null default 'index' check (indexing_policy in ('index','noindex')),
  content_path text,
  content_hash text,
  target_keywords jsonb not null default '[]'::jsonb,
  evidence_ids jsonb not null default '[]'::jsonb,
  schema_types jsonb not null default '[]'::jsonb,
  quality_score numeric(5,2),
  audit_status text not null default 'pending',
  last_reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id, slug, locale)
);
create index pages_project_idx on pages(project_id, slug);
create trigger pages_touch_updated_at before update on pages
  for each row execute function asf_touch_updated_at();

create table evidences (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  project_id uuid not null references projects(id) on delete cascade,
  page_id uuid references pages(id) on delete set null,
  source_type text not null,
  source_title text,
  source_url text,
  publisher text,
  author text,
  published_at timestamptz,
  accessed_at timestamptz not null default now(),
  supports_claim text not null,
  excerpt_hash text,
  license_note text,
  reliability_level risk_level not null default 'medium',
  metadata jsonb not null default '{}'::jsonb
);
create index evidences_project_page_idx on evidences(project_id, page_id);

create table jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  project_id uuid references projects(id) on delete cascade,
  type text not null,
  status job_status not null default 'queued',
  priority integer not null default 100,
  payload jsonb not null default '{}'::jsonb,
  result jsonb,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  run_after timestamptz not null default now(),
  locked_by text,
  locked_until timestamptz,
  heartbeat_at timestamptz,
  error_code text,
  error_message text,
  idempotency_key text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  unique(workspace_id, idempotency_key)
);
create index jobs_pick_idx on jobs(status, run_after, priority desc, created_at);
create index jobs_project_idx on jobs(project_id, created_at desc);
create index jobs_workspace_idx on jobs(workspace_id, created_at desc);
-- At most one active build/audit/preview/release job per project (PRD §10.2).
create unique index jobs_active_singleton_uq on jobs(project_id, type)
  where project_id is not null
    and status in ('queued','retry_wait','running')
    and type in ('build_project','audit_project','preview_project','release_project');

create table agent_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  project_id uuid references projects(id) on delete cascade,
  job_id uuid references jobs(id) on delete set null,
  agent_name text not null,
  prompt_id text not null,
  prompt_version text not null,
  model_provider text not null,
  model_name text not null,
  input_hash text not null,
  output jsonb,
  output_valid boolean not null default false,
  input_tokens integer,
  output_tokens integer,
  estimated_cost numeric(14,6),
  duration_ms integer,
  status text not null,
  error text,
  created_at timestamptz not null default now()
);
create index agent_runs_project_idx on agent_runs(project_id, created_at desc);
create index agent_runs_workspace_idx on agent_runs(workspace_id, created_at desc);

create table audits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  project_id uuid not null references projects(id) on delete cascade,
  page_id uuid references pages(id) on delete cascade,
  audit_type text not null check (audit_type in ('seo','geo','compliance','security','performance','accessibility')),
  decision audit_decision not null,
  score numeric(5,2),
  report jsonb not null,
  ruleset_version text not null,
  created_at timestamptz not null default now()
);
create index audits_project_type_idx on audits(project_id, audit_type, created_at desc);

create table deployments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  project_id uuid not null references projects(id) on delete cascade,
  provider text not null default 'vercel',
  environment text not null check (environment in ('preview','production')),
  status text not null,
  commit_sha text not null,
  deployment_url text,
  initiated_by text not null,
  audit_id uuid references audits(id) on delete set null,
  provider_deployment_id text,
  error jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index deployments_project_idx on deployments(project_id, created_at desc);

create table metrics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  project_id uuid not null references projects(id) on delete cascade,
  metric_source text not null,
  metric_name text not null,
  dimension jsonb not null default '{}'::jsonb,
  metric_date date not null,
  value numeric(18,4),
  unit text,
  fetched_at timestamptz not null default now(),
  unique(project_id, metric_source, metric_name, dimension, metric_date)
);
create index metrics_project_date_idx on metrics(project_id, metric_date desc);

create table project_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  project_id uuid not null references projects(id) on delete cascade,
  job_id uuid references jobs(id) on delete set null,
  actor_type text not null check (actor_type in ('admin','agent','worker','system','provider')),
  actor_id text,
  event_type text not null,
  from_status text,
  to_status text,
  message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index project_events_project_idx on project_events(project_id, created_at desc);

-- Support tables beyond the illustrative baseline --------------------------------

create table api_idempotency (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  method text not null,
  path text not null,
  key text not null,
  request_hash text not null,
  response_status integer,
  response_body jsonb,
  created_at timestamptz not null default now(),
  unique(workspace_id, method, path, key)
);

create table page_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete restrict,
  page_id uuid not null references pages(id) on delete cascade,
  version integer not null,
  title text,
  meta_description text,
  h1 text,
  content_markdown text,
  content_hash text,
  created_by text not null default 'system',
  created_at timestamptz not null default now(),
  unique(page_id, version)
);
