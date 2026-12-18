import { z } from 'zod';
import { FrameworkSchema, SiteTypeSchema } from './enums';
import { KeywordImportItemSchema } from './opportunity';
import { PageSlugSchema } from './site-spec';

export const IdempotencyKeySchema = z.string().min(8).max(200);

export const DiscoverRequestSchema = z.object({
  seed_keywords: z.array(z.string().min(2).max(120)).min(1).max(50),
  locale: z.string().min(2).default('en-US'),
  country: z.string().min(2).default('US'),
  max_suggestions: z.number().int().min(1).max(200).default(50),
  source_policy: z.enum(['approved_providers_only']).default('approved_providers_only'),
});
export type DiscoverRequest = z.infer<typeof DiscoverRequestSchema>;

export const ImportRequestSchema = z.union([
  z.object({
    format: z.literal('json').default('json'),
    items: z.array(KeywordImportItemSchema).min(1).max(5000),
  }),
  z.object({
    format: z.literal('csv'),
    csv: z.string().min(1).max(2_000_000),
    locale: z.string().default('en-US'),
    country: z.string().default('US'),
  }),
]);
export type ImportRequest = z.infer<typeof ImportRequestSchema>;

export const ConvertRequestSchema = z.object({
  site_type: SiteTypeSchema.optional(),
  framework: FrameworkSchema.default('astro'),
  project_slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60),
  approval_reason: z.string().min(10),
  operator_name: z.string().min(2).max(120).optional(),
  operator_contact_url: z.string().url().optional(),
  operator_email: z.string().email().optional(),
  /** Must be explicitly true to create a second project for the same primary keyword. */
  allow_duplicate_keyword: z.boolean().optional(),
});
export type ConvertRequest = z.infer<typeof ConvertRequestSchema>;

export const BuildRequestSchema = z.object({
  build_version: z.string().min(1).default('mvp-1'),
  include_content: z.boolean().default(true),
  create_preview: z.boolean().default(true),
  requested_by: z.literal('admin').default('admin'),
});
export type BuildRequest = z.infer<typeof BuildRequestSchema>;

export const AuditRequestSchema = z.object({
  audit_types: z
    .array(z.enum(['seo', 'geo', 'compliance']))
    .optional(),
  requested_by: z.literal('admin').default('admin'),
});

export const ReleaseRequestSchema = z.object({
  approval_reason: z.string().min(10).max(500).optional(),
  create_github_pr: z.boolean().default(true),
});

export const RollbackRequestSchema = z.object({
  to_deployment_id: z.string().optional(),
  to_commit_sha: z.string().optional(),
  reason: z.string().min(5).max(300),
});

export const PauseRequestSchema = z.object({ reason: z.string().max(300).optional() });

export const API_ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'INVALID_STATE',
  'GATE_BLOCKED',
  'PAYLOAD_TOO_LARGE',
  'INTERNAL_ERROR',
] as const;

export interface ApiErrorBody {
  error: {
    code: (typeof API_ERROR_CODES)[number];
    message: string;
    details?: Array<{ field: string; issue: string }>;
    request_id: string;
  };
}

export const PaginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(500).optional(),
});

export const PageListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(500).optional(),
  status: z.string().optional(),
});

/** Helpers for turning Zod issues into the PRD's {field, issue} details shape. */
export function zodIssues(error: z.ZodError): Array<{ field: string; issue: string }> {
  return error.issues.map((issue) => ({
    field: issue.path.join('.') || '(root)',
    issue: issue.message,
  }));
}

export const PaginatedResponseSchema = <T extends z.ZodTypeAny>(item: T) =>
  z.object({
    items: z.array(item),
    next_cursor: z.string().nullable(),
  });

export const ApiSuccessSchema = z.object({ ok: z.literal(true) });

export const PagePathQuerySchema = z.object({ slug: PageSlugSchema.optional() });
