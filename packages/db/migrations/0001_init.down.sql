-- Rollback for 0001_init.sql (destructive — take a backup first).
-- Applied manually: psql "$DATABASE_URL" -f packages/db/migrations/0001_init.down.sql
drop table if exists page_versions;
drop table if exists api_idempotency;
drop table if exists project_events;
drop table if exists metrics;
drop table if exists deployments;
drop table if exists audits;
drop table if exists agent_runs;
drop table if exists jobs;
drop table if exists evidences;
drop table if exists pages;
drop table if exists domains;
drop table if exists opportunities;
drop table if exists keywords;
drop table if exists projects;
drop table if exists workspaces;
drop function if exists asf_touch_updated_at();
drop type if exists risk_level;
drop type if exists audit_decision;
drop type if exists job_status;
drop type if exists site_type;
drop type if exists project_status;
