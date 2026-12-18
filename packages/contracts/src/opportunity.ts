import { z } from 'zod';
import { IntentSchema, OpportunityDecisionSchema } from './enums';

export const KeywordImportItemSchema = z.object({
  keyword: z.string().min(2).max(200),
  locale: z.string().min(2).max(16).default('en-US'),
  country: z.string().min(2).max(3).default('US'),
  intent: IntentSchema.optional(),
  volume: z.number().int().nonnegative().nullable().optional(),
  cpc: z.number().nonnegative().nullable().optional(),
  difficulty: z.number().min(0).max(100).nullable().optional(),
  provider: z.string().max(80).optional(),
  providerRecordId: z.string().max(200).optional(),
  metricsAsOf: z.string().max(40).optional(),
  confidence: z.number().min(0).max(100).nullable().optional(),
  serpSnapshot: z.record(z.string(), z.unknown()).optional(),
  business_model: z.array(z.string()).optional(),
  differentiation_notes: z.string().max(1000).optional(),
  evidence: z.array(z.record(z.string(), z.unknown())).optional(),
  /** Lifecycle window: seasonality / launch-window support (all optional). */
  window_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  window_expire_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  seasonality: z.string().max(80).optional(),
  event_name: z.string().max(200).optional(),
  keyword_cluster: z.string().max(200).optional(),
  originality_notes: z.string().max(1000).optional(),
});
export type KeywordImportItem = z.infer<typeof KeywordImportItemSchema>;

export const KeywordSuggestionSchema = z.object({
  keyword: z.string().min(2),
  normalized_keyword: z.string().min(2),
  intent: IntentSchema,
  locale: z.string().min(2),
  country: z.string().min(2),
  volume: z.number().nullable(),
  cpc: z.number().nullable(),
  difficulty: z.number().nullable(),
  page_type: z.string().min(1),
  user_task: z.string().min(5),
  serp_gap: z.string().nullable(),
  evidence_ids: z.array(z.string()).default([]),
  confidence: z.number().min(0).max(100).nullable(),
  warnings: z.array(z.string()).default([]),
});
export type KeywordSuggestion = z.infer<typeof KeywordSuggestionSchema>;

export const KeywordResearchOutputSchema = z.object({
  keywords: z.array(KeywordSuggestionSchema).max(200),
});
export type KeywordResearchOutput = z.infer<typeof KeywordResearchOutputSchema>;

export const SubscoresSchema = z.object({
  demand: z.number().min(0).max(100),
  competitionEase: z.number().min(0).max(100),
  monetization: z.number().min(0).max(100),
  differentiation: z.number().min(0).max(100),
  geoPotential: z.number().min(0).max(100),
  costEfficiency: z.number().min(0).max(100),
});
export type Subscores = z.infer<typeof SubscoresSchema>;

export const OPPORTUNITY_WEIGHTS: Record<keyof Subscores, number> = {
  demand: 0.2,
  competitionEase: 0.2,
  monetization: 0.25,
  differentiation: 0.2,
  geoPotential: 0.1,
  costEfficiency: 0.05,
};

export function calculateOpportunityScore(subscores: Subscores): number {
  const total = (Object.keys(OPPORTUNITY_WEIGHTS) as Array<keyof Subscores>).reduce(
    (sum, key) => sum + subscores[key] * OPPORTUNITY_WEIGHTS[key],
    0,
  );
  return Math.round(total * 100) / 100;
}

export const HARD_REJECT_FLAGS = new Set([
  'trademark_impersonation',
  'illegal_or_restricted_goods',
  'unauthorized_data_source',
  'high_risk_category',
  'copyright_infringement',
]);

/**
 * Deterministic threshold logic from PRD §5.2. An LLM score alone can never
 * bypass it: missing core data or a hard-reject flag always short-circuits.
 */
export function resolveOpportunityDecision(input: {
  score: number;
  missingData: string[];
  riskFlags: string[];
}): z.infer<typeof OpportunityDecisionSchema> {
  if (input.riskFlags.some((flag) => HARD_REJECT_FLAGS.has(flag))) return 'reject';
  if (input.missingData.length > 0) return 'insufficient_data';
  if (input.riskFlags.some((flag) => flag.startsWith('needs_review:'))) return 'hold';
  if (input.score >= 70) return 'shortlist';
  if (input.score >= 55) return 'hold';
  return 'reject';
}

export const OpportunityScoreOutputSchema = z
  .object({
    score: z.number().min(0).max(100),
    subscores: SubscoresSchema,
    rationale: z.string().min(20),
    business_model: z.array(z.string()).default([]),
    estimated_build_scope: z
      .object({
        summary: z.string().optional(),
        pages: z.number().int().min(1).max(30).optional(),
        features: z.array(z.string()).optional(),
      })
      .default({}),
    risk_flags: z.array(z.string()).default([]),
    missing_data: z.array(z.string()).default([]),
    decision: OpportunityDecisionSchema,
  })
  .superRefine((value, ctx) => {
    const expected = calculateOpportunityScore(value.subscores);
    if (Math.abs(expected - value.score) > 0.5) {
      ctx.addIssue({
        code: 'custom',
        path: ['score'],
        message: `score ${value.score} does not match weighted subscores (${expected})`,
      });
    }
    const resolved = resolveOpportunityDecision({
      score: value.score,
      missingData: value.missing_data,
      riskFlags: value.risk_flags,
    });
    if (resolved !== value.decision) {
      ctx.addIssue({
        code: 'custom',
        path: ['decision'],
        message: `decision must be ${resolved} for score=${value.score}, missing_data=${value.missing_data.length}, risk_flags=${value.risk_flags.join(',')}`,
      });
    }
  });
export type OpportunityScoreOutput = z.infer<typeof OpportunityScoreOutputSchema>;

export const ScoringInputSchema = z.object({
  keyword: z.string().min(2),
  locale: z.string().min(2),
  country: z.string().min(2),
  volume: z.number().nullable(),
  cpc: z.number().nullable(),
  difficulty: z.number().nullable(),
  intent: IntentSchema.nullable(),
  serp_snapshot: z.record(z.string(), z.unknown()).default({}),
  business_model: z.array(z.string()).default([]),
  existing_projects: z.array(z.string()).default([]),
});
export type ScoringInput = z.infer<typeof ScoringInputSchema>;
