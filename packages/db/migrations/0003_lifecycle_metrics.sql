-- Lifecycle windows, keyword clusters and originality notes (research phase 2).
-- All columns are nullable so existing rows remain valid; no data rewrite needed.
alter table keywords add column if not exists window_start date;
alter table keywords add column if not exists window_expire_at date;
alter table keywords add column if not exists seasonality text;
alter table keywords add column if not exists event_name text;
alter table keywords add column if not exists keyword_cluster text;
alter table keywords add column if not exists originality_notes text;

create index if not exists keywords_window_expire_idx on keywords(window_expire_at);
create index if not exists keywords_cluster_idx on keywords(workspace_id, keyword_cluster);

-- The metrics table already exists (0001). Its unique constraint is:
-- (project_id, metric_source, metric_name, dimension, metric_date) — import
-- uses ON CONFLICT so repeated ingestion of a report is idempotent/upserting.
comment on table metrics is 'Post-release measurement rows. Sources: gsc, analytics, crawler_logs, manual; never invent missing values.';
