import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

export const projectStatusEnum = pgEnum('project_status', [
  'draft',
  'researching',
  'scored',
  'shortlisted',
  'spec_ready',
  'generating',
  'auditing',
  'blocked',
  'preview_ready',
  'release_ready',
  'deployed',
  'monitoring',
  'maintenance',
  'failed',
  'paused',
  'archived',
]);
export const siteTypeEnum = pgEnum('site_type', ['tool', 'calculator', 'directory', 'comparison', 'content']);
export const jobStatusEnum = pgEnum('job_status', [
  'queued',
  'running',
  'retry_wait',
  'succeeded',
  'failed',
  'cancelled',
]);
export const auditDecisionEnum = pgEnum('audit_decision', ['pass', 'pass_with_warnings', 'needs_human_review', 'block']);
export const riskLevelEnum = pgEnum('risk_level', ['low', 'medium', 'high', 'critical']);

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const workspaces = pgTable('workspaces', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    status: projectStatusEnum('status').notNull().default('draft'),
    siteType: siteTypeEnum('site_type').notNull(),
    primaryLocale: text('primary_locale').notNull().default('en'),
    supportedLocales: text('supported_locales')
      .array()
      .notNull()
      .default(sql`array['en']::text[]`),
    targetCountries: text('target_countries')
      .array()
      .notNull()
      .default(sql`array[]::text[]`),
    primaryKeyword: text('primary_keyword'),
    domainPrimary: text('domain_primary'),
    repoPath: text('repo_path'),
    vercelProjectId: text('vercel_project_id'),
    productionUrl: text('production_url'),
    framework: text('framework').notNull().default('astro'),
    riskProfile: riskLevelEnum('risk_profile').notNull().default('low'),
    valueProposition: text('value_proposition'),
    brief: jsonb('brief').$type<Record<string, unknown>>().notNull().default({}),
    config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [unique('projects_workspace_slug_uq').on(table.workspaceId, table.slug)],
);
export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;

export const keywords = pgTable(
  'keywords',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'restrict' }),
    keyword: text('keyword').notNull(),
    normalizedKeyword: text('normalized_keyword').notNull(),
    locale: text('locale').notNull(),
    country: text('country').notNull(),
    intent: text('intent'),
    volume: integer('volume'),
    cpc: numeric('cpc', { precision: 12, scale: 4 }),
    difficulty: numeric('difficulty', { precision: 6, scale: 2 }),
    provider: text('provider'),
    providerRecordId: text('provider_record_id'),
    metricsAsOf: date('metrics_as_of', { mode: 'string' }),
    serpSnapshot: jsonb('serp_snapshot').$type<Record<string, unknown>>().notNull().default({}),
    evidence: jsonb('evidence').$type<unknown[]>().notNull().default([]),
    confidence: numeric('confidence', { precision: 5, scale: 2 }),
    windowStart: date('window_start', { mode: 'string' }),
    windowExpireAt: date('window_expire_at', { mode: 'string' }),
    seasonality: text('seasonality'),
    eventName: text('event_name'),
    keywordCluster: text('keyword_cluster'),
    originalityNotes: text('originality_notes'),
    createdAt: createdAt(),
  },
  (table) => [
    unique('keywords_workspace_norm_locale_country_uq').on(
      table.workspaceId,
      table.normalizedKeyword,
      table.locale,
      table.country,
    ),
  ],
);
export type Keyword = typeof keywords.$inferSelect;
export type NewKeyword = typeof keywords.$inferInsert;

export const opportunities = pgTable('opportunities', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'restrict' }),
  keywordId: uuid('keyword_id')
    .notNull()
    .references(() => keywords.id, { onDelete: 'restrict' }),
  decision: text('decision').notNull(),
  score: numeric('score', { precision: 5, scale: 2 }),
  subscores: jsonb('subscores').$type<Record<string, unknown>>().notNull().default({}),
  rationale: text('rationale'),
  businessModel: jsonb('business_model').$type<unknown[]>().notNull().default([]),
  buildScope: jsonb('build_scope').$type<Record<string, unknown>>().notNull().default({}),
  riskFlags: jsonb('risk_flags').$type<unknown[]>().notNull().default([]),
  missingData: jsonb('missing_data').$type<unknown[]>().notNull().default([]),
  createdProjectId: uuid('created_project_id').references(() => projects.id, { onDelete: 'set null' }),
  evaluatedAt: timestamp('evaluated_at', { withTimezone: true }).notNull().defaultNow(),
});
export type Opportunity = typeof opportunities.$inferSelect;

export const domains = pgTable('domains', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'restrict' }),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  hostname: text('hostname').notNull().unique(),
  role: text('role').notNull().default('primary'),
  registrar: text('registrar'),
  dnsProvider: text('dns_provider'),
  verificationStatus: text('verification_status').notNull().default('pending'),
  tlsStatus: text('tls_status').notNull().default('pending'),
  dnsInstructions: jsonb('dns_instructions').$type<Record<string, unknown>>().notNull().default({}),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  createdAt: createdAt(),
});
export type Domain = typeof domains.$inferSelect;

export const pages = pgTable(
  'pages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'restrict' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    pageType: text('page_type').notNull(),
    locale: text('locale').notNull(),
    title: text('title'),
    metaDescription: text('meta_description'),
    h1: text('h1'),
    canonicalUrl: text('canonical_url'),
    indexingPolicy: text('indexing_policy').notNull().default('index'),
    contentPath: text('content_path'),
    contentHash: text('content_hash'),
    targetKeywords: jsonb('target_keywords').$type<string[]>().notNull().default([]),
    evidenceIds: jsonb('evidence_ids').$type<string[]>().notNull().default([]),
    schemaTypes: jsonb('schema_types').$type<string[]>().notNull().default([]),
    qualityScore: numeric('quality_score', { precision: 5, scale: 2 }),
    auditStatus: text('audit_status').notNull().default('pending'),
    lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [unique('pages_project_slug_locale_uq').on(table.projectId, table.slug, table.locale)],
);
export type Page = typeof pages.$inferSelect;
export type NewPage = typeof pages.$inferInsert;

export const evidences = pgTable('evidences', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'restrict' }),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  pageId: uuid('page_id').references(() => pages.id, { onDelete: 'set null' }),
  sourceType: text('source_type').notNull(),
  sourceTitle: text('source_title'),
  sourceUrl: text('source_url'),
  publisher: text('publisher'),
  author: text('author'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  accessedAt: timestamp('accessed_at', { withTimezone: true }).notNull().defaultNow(),
  supportsClaim: text('supports_claim').notNull(),
  excerptHash: text('excerpt_hash'),
  licenseNote: text('license_note'),
  reliabilityLevel: riskLevelEnum('reliability_level').notNull().default('medium'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
});
export type Evidence = typeof evidences.$inferSelect;

export const jobs = pgTable('jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'restrict' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  status: jobStatusEnum('status').notNull().default('queued'),
  priority: integer('priority').notNull().default(100),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  result: jsonb('result').$type<Record<string, unknown> | null>(),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  runAfter: timestamp('run_after', { withTimezone: true }).notNull().defaultNow(),
  lockedBy: text('locked_by'),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  heartbeatAt: timestamp('heartbeat_at', { withTimezone: true }),
  errorCode: text('error_code'),
  errorMessage: text('error_message'),
  idempotencyKey: text('idempotency_key'),
  createdAt: createdAt(),
  startedAt: timestamp('started_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
});
export type Job = typeof jobs.$inferSelect;

export const agentRuns = pgTable('agent_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'restrict' }),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'set null' }),
  agentName: text('agent_name').notNull(),
  promptId: text('prompt_id').notNull(),
  promptVersion: text('prompt_version').notNull(),
  modelProvider: text('model_provider').notNull(),
  modelName: text('model_name').notNull(),
  inputHash: text('input_hash').notNull(),
  output: jsonb('output').$type<unknown>(),
  outputValid: boolean('output_valid').notNull().default(false),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  estimatedCost: numeric('estimated_cost', { precision: 14, scale: 6 }),
  durationMs: integer('duration_ms'),
  status: text('status').notNull(),
  error: text('error'),
  createdAt: createdAt(),
});
export type AgentRun = typeof agentRuns.$inferSelect;

export const audits = pgTable('audits', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'restrict' }),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  pageId: uuid('page_id').references(() => pages.id, { onDelete: 'cascade' }),
  auditType: text('audit_type').notNull(),
  decision: auditDecisionEnum('decision').notNull(),
  score: numeric('score', { precision: 5, scale: 2 }),
  report: jsonb('report').$type<Record<string, unknown>>().notNull(),
  rulesetVersion: text('ruleset_version').notNull(),
  createdAt: createdAt(),
});
export type Audit = typeof audits.$inferSelect;

export const deployments = pgTable('deployments', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'restrict' }),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull().default('vercel'),
  environment: text('environment').notNull(),
  status: text('status').notNull(),
  commitSha: text('commit_sha').notNull(),
  deploymentUrl: text('deployment_url'),
  initiatedBy: text('initiated_by').notNull(),
  auditId: uuid('audit_id').references(() => audits.id, { onDelete: 'set null' }),
  providerDeploymentId: text('provider_deployment_id'),
  error: jsonb('error').$type<Record<string, unknown> | null>(),
  createdAt: createdAt(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
});
export type Deployment = typeof deployments.$inferSelect;

export const metrics = pgTable('metrics', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'restrict' }),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  metricSource: text('metric_source').notNull(),
  metricName: text('metric_name').notNull(),
  dimension: jsonb('dimension').$type<Record<string, unknown>>().notNull().default({}),
  metricDate: date('metric_date', { mode: 'string' }).notNull(),
  value: numeric('value', { precision: 18, scale: 4 }),
  unit: text('unit'),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
});
export type Metric = typeof metrics.$inferSelect;

export const projectEvents = pgTable('project_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'restrict' }),
  projectId: uuid('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  jobId: uuid('job_id').references(() => jobs.id, { onDelete: 'set null' }),
  actorType: text('actor_type').notNull(),
  actorId: text('actor_id'),
  eventType: text('event_type').notNull(),
  fromStatus: text('from_status'),
  toStatus: text('to_status'),
  message: text('message'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
});
export type ProjectEvent = typeof projectEvents.$inferSelect;

export const apiIdempotency = pgTable('api_idempotency', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'restrict' }),
  method: text('method').notNull(),
  path: text('path').notNull(),
  key: text('key').notNull(),
  requestHash: text('request_hash').notNull(),
  responseStatus: integer('response_status'),
  responseBody: jsonb('response_body').$type<unknown>(),
  createdAt: createdAt(),
});

export const pageVersions = pgTable('page_versions', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'restrict' }),
  pageId: uuid('page_id')
    .notNull()
    .references(() => pages.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  title: text('title'),
  metaDescription: text('meta_description'),
  h1: text('h1'),
  contentMarkdown: text('content_markdown'),
  contentHash: text('content_hash'),
  createdBy: text('created_by').notNull().default('system'),
  createdAt: createdAt(),
});
export type PageVersion = typeof pageVersions.$inferSelect;

export const schema = {
  workspaces,
  projects,
  keywords,
  opportunities,
  domains,
  pages,
  evidences,
  jobs,
  agentRuns,
  audits,
  deployments,
  metrics,
  projectEvents,
  apiIdempotency,
  pageVersions,
};

export type Schema = typeof schema;

export { index };
