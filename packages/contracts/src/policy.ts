import { z } from 'zod';

export const RobotsPolicyConfigSchema = z.object({
  allow_googlebot: z.boolean().default(true),
  allow_bingbot: z.boolean().default(true),
  allow_oai_searchbot: z.boolean().default(true),
  allow_gptbot: z.boolean().default(false),
});
export type RobotsPolicyConfig = z.infer<typeof RobotsPolicyConfigSchema>;

export const ContentPolicySchema = z.object({
  require_evidence_for_factual_claims: z.boolean().default(true),
  require_two_sources_for_material_claims: z.boolean().default(true),
  max_pages_initial: z.number().int().min(1).max(30).default(12),
  max_words_per_article: z.number().int().min(100).max(5000).default(1800),
});

export const BudgetPolicySchema = z.object({
  daily_llm_cost_usd: z.number().nonnegative().default(10),
  project_llm_cost_usd: z.number().nonnegative().default(25),
  max_agent_retries: z.number().int().min(0).max(5).default(2),
});

export const ProjectConfigSchema = z.object({
  publishing_policy: z.enum(['pr_required', 'auto_merge']).default('pr_required'),
  release_policy: z.enum(['manual_admin', 'auto_low_risk']).default('manual_admin'),
  robots_policy: RobotsPolicyConfigSchema.prefault({}),
  content_policy: ContentPolicySchema.prefault({}),
  budget_policy: BudgetPolicySchema.prefault({}),
  data_inventory: z.array(z.record(z.string(), z.unknown())).default([]),
});
export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;

export const DEFAULT_PROJECT_CONFIG: ProjectConfig = {
  publishing_policy: 'pr_required',
  release_policy: 'manual_admin',
  robots_policy: {
    allow_googlebot: true,
    allow_bingbot: true,
    allow_oai_searchbot: true,
    allow_gptbot: false,
  },
  content_policy: {
    require_evidence_for_factual_claims: true,
    require_two_sources_for_material_claims: true,
    max_pages_initial: 12,
    max_words_per_article: 1800,
  },
  budget_policy: { daily_llm_cost_usd: 10, project_llm_cost_usd: 25, max_agent_retries: 2 },
  data_inventory: [],
};

export function resolveProjectConfig(raw: unknown): ProjectConfig {
  const parsed = ProjectConfigSchema.safeParse(raw ?? {});
  if (parsed.success) return parsed.data;
  return DEFAULT_PROJECT_CONFIG;
}
