import { z } from 'zod';
import { BuildRequestSchema, DiscoverRequestSchema } from './api';
import { JobTypeSchema } from './enums';

export const DiscoverKeywordsPayloadSchema = DiscoverRequestSchema;
export const ScoreOpportunityPayloadSchema = z
  .object({
    keywordId: z.string().min(1).optional(),
    opportunityId: z.string().min(1).optional(),
  })
  .refine((v) => Boolean(v.keywordId || v.opportunityId), 'keywordId or opportunityId is required');

export const ArchitectProjectPayloadSchema = z.object({}).default({});

export const BuildProjectPayloadSchema = BuildRequestSchema.extend({
  source: z.enum(['api', 'demo', 'test']).default('api'),
});

export const AuditProjectPayloadSchema = z.object({
  audit_types: z.array(z.enum(['seo', 'geo', 'compliance'])).optional(),
  trigger: z.enum(['api', 'build', 'preview']).default('api'),
});

export const PreviewProjectPayloadSchema = z.object({
  create_preview: z.boolean().default(true),
});

export const ReleaseProjectPayloadSchema = z.object({
  approval_reason: z.string().min(10).max(500).optional(),
  create_github_pr: z.boolean().default(true),
});

export const RollbackProjectPayloadSchema = z.object({
  to_deployment_id: z.string().optional(),
  to_commit_sha: z.string().optional(),
  reason: z.string().min(5).max(300),
});

export const HealthCheckPayloadSchema = z.object({
  url: z.string().url().optional(),
});

export const JOB_PAYLOAD_SCHEMAS = {
  discover_keywords: DiscoverKeywordsPayloadSchema,
  score_opportunity: ScoreOpportunityPayloadSchema,
  architect_project: ArchitectProjectPayloadSchema,
  build_project: BuildProjectPayloadSchema,
  audit_project: AuditProjectPayloadSchema,
  preview_project: PreviewProjectPayloadSchema,
  release_project: ReleaseProjectPayloadSchema,
  rollback_project: RollbackProjectPayloadSchema,
  health_check: HealthCheckPayloadSchema,
} satisfies Record<z.infer<typeof JobTypeSchema>, z.ZodTypeAny>;

export type JobPayloadFor<T extends z.infer<typeof JobTypeSchema>> = z.infer<(typeof JOB_PAYLOAD_SCHEMAS)[T]>;

export const JobTypeList = Object.keys(JOB_PAYLOAD_SCHEMAS) as Array<z.infer<typeof JobTypeSchema>>;

export const JOB_TYPES_WITH_SINGLETON_LOCK = new Set([
  'build_project',
  'audit_project',
  'preview_project',
  'release_project',
]);

export const TERMINAL_JOB_STATUSES = new Set(['succeeded', 'failed', 'cancelled']);
