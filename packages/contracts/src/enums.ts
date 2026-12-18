import { z } from 'zod';

export const RiskLevelSchema = z.enum(['low', 'medium', 'high', 'critical']);
export type RiskLevel = z.infer<typeof RiskLevelSchema>;

export const SiteTypeSchema = z.enum(['tool', 'calculator', 'directory', 'comparison', 'content']);
export type SiteType = z.infer<typeof SiteTypeSchema>;

export const ProjectStatusSchema = z.enum([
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
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;

export const JobStatusSchema = z.enum(['queued', 'running', 'retry_wait', 'succeeded', 'failed', 'cancelled']);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const AuditTypeSchema = z.enum(['seo', 'geo', 'compliance', 'security', 'performance', 'accessibility']);
export type AuditType = z.infer<typeof AuditTypeSchema>;

export const AuditDecisionSchema = z.enum(['pass', 'pass_with_warnings', 'needs_human_review', 'block']);
export type AuditDecision = z.infer<typeof AuditDecisionSchema>;

export const SeveritySchema = z.enum(['info', 'low', 'medium', 'high', 'critical']);
export type Severity = z.infer<typeof SeveritySchema>;

export const CheckStatusSchema = z.enum(['pass', 'warning', 'fail', 'not_applicable']);
export type CheckStatus = z.infer<typeof CheckStatusSchema>;

export const IndexingPolicySchema = z.enum(['index', 'noindex']);
export type IndexingPolicy = z.infer<typeof IndexingPolicySchema>;

export const IntentSchema = z.enum(['informational', 'navigational', 'commercial', 'transactional', 'mixed']);
export type SearchIntent = z.infer<typeof IntentSchema>;

export const OpportunityDecisionSchema = z.enum(['shortlist', 'hold', 'reject', 'insufficient_data']);
export type OpportunityDecision = z.infer<typeof OpportunityDecisionSchema>;

export const PageTypeSchema = z.enum([
  'home',
  'tool',
  'guide',
  'directory',
  'about',
  'contact',
  'privacy',
  'terms',
  'changelog',
  'article',
  'comparison',
  'faq',
]);
export type PageType = z.infer<typeof PageTypeSchema>;

export const AgentNameSchema = z.enum([
  'keyword-research',
  'opportunity-scoring',
  'site-architect',
  'content-writer',
  'seo-audit',
  'geo-audit',
  'compliance-gate',
  'monitor-growth',
]);
export type AgentName = z.infer<typeof AgentNameSchema>;

export const JobTypeSchema = z.enum([
  'discover_keywords',
  'score_opportunity',
  'architect_project',
  'build_project',
  'audit_project',
  'preview_project',
  'release_project',
  'rollback_project',
  'health_check',
]);
export type JobType = z.infer<typeof JobTypeSchema>;

export const ActorTypeSchema = z.enum(['admin', 'agent', 'worker', 'system', 'provider']);
export type ActorType = z.infer<typeof ActorTypeSchema>;

export const DeploymentEnvironmentSchema = z.enum(['preview', 'production']);
export type DeploymentEnvironment = z.infer<typeof DeploymentEnvironmentSchema>;

export const DeploymentStatusSchema = z.enum(['pending', 'building', 'ready', 'error', 'cancelled']);
export type DeploymentStatus = z.infer<typeof DeploymentStatusSchema>;

export const FrameworkSchema = z.enum(['astro', 'nextjs']);
export type Framework = z.infer<typeof FrameworkSchema>;

export const MonetizationSchema = z.enum(['ads', 'affiliate', 'subscription', 'lead_gen', 'none']);
export type Monetization = z.infer<typeof MonetizationSchema>;
