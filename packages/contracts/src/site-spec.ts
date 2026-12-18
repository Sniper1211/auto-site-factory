import { z } from 'zod';
import {
  FrameworkSchema,
  IndexingPolicySchema,
  MonetizationSchema,
  PageTypeSchema,
  RiskLevelSchema,
  SiteTypeSchema,
} from './enums';

/** Page paths must be lowercase, hyphenated, slash-delimited, always beginning with "/". */
export const PageSlugSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/?)*$/, 'slug must be lowercase path-like, e.g. /about/');
export const SiteSlugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'invalid site slug').max(60);

export const EvidenceRefSchema = z.object({
  evidenceId: z.string().min(1),
  supportsClaim: z.string().min(10),
});

export const EvidenceRecordSchema = z.object({
  id: z.string().min(1),
  sourceType: z.enum(['official_doc', 'primary_data', 'independent_test', 'industry_report', 'reference', 'self_measured']),
  sourceTitle: z.string().min(3),
  sourceUrl: z.string().url().optional(),
  publisher: z.string().optional(),
  author: z.string().optional(),
  publishedAt: z.string().optional(),
  accessedAt: z.string(),
  supportsClaim: z.string().min(10),
  excerptHash: z.string().optional(),
  licenseNote: z.string().optional(),
  reliabilityLevel: RiskLevelSchema.default('medium'),
});

export const ClaimSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(10),
  pageSlug: PageSlugSchema.optional(),
  evidenceIds: z.array(z.string()).default([]),
  asOf: z.string().optional(),
  kind: z.enum(['fact', 'calculation', 'inference', 'opinion']).default('fact'),
});

export const FeatureInputSchema = z.object({
  name: z.string().min(1),
  type: z.string().min(1),
  required: z.boolean(),
});

export const FeatureOutputSchema = z.object({
  name: z.string().min(1),
  type: z.string().min(1),
});

export const FeatureTestCaseSchema = z.object({
  input: z.record(z.string(), z.unknown()),
  expected: z.unknown(),
});

export const FeatureSpecSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(2),
  description: z.string().min(20),
  inputs: z.array(FeatureInputSchema).default([]),
  outputs: z.array(FeatureOutputSchema).default([]),
  testCases: z.array(FeatureTestCaseSchema).min(1),
  blueprint: z.string().optional(),
});

export const PageSpecSchema = z.object({
  slug: PageSlugSchema,
  pageType: PageTypeSchema,
  locale: z.string().min(2).max(12),
  title: z.string().min(10).max(70),
  metaDescription: z.string().min(50).max(170),
  h1: z.string().min(3).max(100),
  userIntent: z.string().min(10),
  uniqueValue: z.string().min(20),
  evidence: z.array(EvidenceRefSchema).default([]),
  indexingPolicy: IndexingPolicySchema.default('index'),
  primaryKeyword: z.string().optional(),
  targetKeywords: z.array(z.string()).default([]),
  schemaTypes: z.array(z.string()).default([]),
});

export const OperatorSchema = z.object({
  name: z.string().min(2).max(120),
  contactUrl: z.string().url(),
  contactEmail: z.string().email().optional(),
  country: z.string().min(2).max(60).optional(),
  about: z.string().min(20).max(500).optional(),
});

export const DataInventoryItemSchema = z.object({
  category: z.string().min(2),
  collected: z.boolean(),
  purpose: z.string().min(3),
  thirdParty: z.string().optional(),
  policyUrl: z.string().url().optional(),
});

export const RobotsPolicySchema = z.object({
  allow_googlebot: z.boolean().default(true),
  allow_bingbot: z.boolean().default(true),
  allow_oai_searchbot: z.boolean().default(true),
  allow_gptbot: z.boolean().default(false),
});

export type DataInventoryItem = z.infer<typeof DataInventoryItemSchema>;

export const SiteSpecSchema = z.object({
  projectSlug: SiteSlugSchema,
  siteName: z.string().min(2).max(80),
  siteType: SiteTypeSchema,
  framework: FrameworkSchema,
  primaryLocale: z.string().min(2).max(12),
  supportedLocales: z.array(z.string().min(2).max(12)).optional(),
  targetCountries: z.array(z.string().length(2)).min(1),
  audience: z.string().min(20),
  userProblem: z.string().min(20),
  valueProposition: z.string().min(20),
  riskProfile: RiskLevelSchema,
  features: z.array(FeatureSpecSchema).min(1),
  pages: z.array(PageSpecSchema).min(4).max(30),
  monetization: z.array(MonetizationSchema),
  requiredDisclosures: z.array(z.string()),
  acceptanceTests: z.array(z.string().min(10)).min(3),
  operator: OperatorSchema.optional(),
  baseUrl: z.string().url().optional(),
  toolBlueprint: z.enum(['percentage-calculator']).optional(),
  dataInventory: z.array(DataInventoryItemSchema).default([]),
  robotsPolicy: RobotsPolicySchema.optional(),
  claims: z.array(ClaimSchema).default([]),
  evidences: z.array(EvidenceRecordSchema).default([]),
});

export type SiteSpec = z.infer<typeof SiteSpecSchema>;
export type PageSpec = z.infer<typeof PageSpecSchema>;
export type FeatureSpec = z.infer<typeof FeatureSpecSchema>;
export type EvidenceRecord = z.infer<typeof EvidenceRecordSchema>;
export type Claim = z.infer<typeof ClaimSchema>;
export type Operator = z.infer<typeof OperatorSchema>;

/** PRD §6.1 brief — the scope-level summary stored on the project. */
export const ProjectBriefSchema = z.object({
  site_name: z.string().min(2),
  site_slug: SiteSlugSchema,
  site_type: SiteTypeSchema,
  primary_locale: z.string().min(2),
  supported_locales: z.array(z.string().min(2)).min(1),
  target_countries: z.array(z.string().length(2)).min(1),
  primary_keyword: z.string().min(2),
  audience: z.string().min(20),
  user_problem: z.string().min(20),
  value_proposition: z.string().min(20),
  core_features: z.array(z.string()).min(1),
  monetization_model: z.array(MonetizationSchema),
  risk_profile: RiskLevelSchema,
  framework: FrameworkSchema,
});
export type ProjectBrief = z.infer<typeof ProjectBriefSchema>;

export const StoredBriefSchema = z.object({
  brief: ProjectBriefSchema.optional(),
  spec: SiteSpecSchema.optional(),
  site_url: z.string().optional(),
  primary_keyword: z.string().optional(),
  blockers: z.array(z.string()).optional(),
  paused_from: z.string().optional(),
});
export type StoredBrief = z.infer<typeof StoredBriefSchema>;
