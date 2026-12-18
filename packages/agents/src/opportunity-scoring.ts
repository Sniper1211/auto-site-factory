import {
  OpportunityScoreOutputSchema,
  type OpportunityScoreOutput,
  type ScoringInput,
} from '@asf/contracts';
import type { Database, Keyword } from '@asf/db';
import type { LLMProvider } from '@asf/providers';
import { getPrompt } from './prompt-registry';
import { runStructuredAgent } from './runner';

const HIGH_RISK_KEYWORD = /(loan|mortgage|insurance|lawyer|attorney|medical|diagnosis|dosage|casino|gambling|crypto|investment|tax filing)/i;

export function inferSiteType(keyword: string): 'calculator' | 'tool' {
  return /(calculator|calculate|\bcalc\b|converter|percentage)/i.test(keyword) ? 'calculator' : 'tool';
}

/** Deterministic risk flags from the keyword text — actual risk review still needed. */
export function inferRiskFlags(keyword: string): string[] {
  return HIGH_RISK_KEYWORD.test(keyword) ? ['needs_review:regulated_or_high_risk_category'] : [];
}

export function buildScoringContext(keyword: Keyword): ScoringInput & Record<string, unknown> {
  const snapshot = (keyword.serpSnapshot ?? {}) as Record<string, unknown>;
  const businessModel = Array.isArray(snapshot.business_model)
    ? snapshot.business_model.filter((v): v is string => typeof v === 'string')
    : [];
  const differentiation = typeof snapshot.differentiation_notes === 'string' ? snapshot.differentiation_notes : '';
  return {
    keyword: keyword.keyword,
    locale: keyword.locale,
    country: keyword.country,
    volume: keyword.volume,
    cpc: keyword.cpc !== null ? Number(keyword.cpc) : null,
    difficulty: keyword.difficulty !== null ? Number(keyword.difficulty) : null,
    intent: (keyword.intent as ScoringInput['intent']) ?? null,
    serp_snapshot: keyword.serpSnapshot,
    business_model: businessModel,
    differentiation_notes: differentiation,
    site_type: inferSiteType(keyword.keyword),
    risk_flags: inferRiskFlags(keyword.keyword),
    existing_projects: [],
  };
}

export interface OpportunityScoringAgentOptions {
  db: Database;
  llm: LLMProvider;
  workspaceId: string;
  projectId?: string | null;
  jobId?: string | null;
  keyword: Keyword;
}

export async function runOpportunityScoringAgent(
  options: OpportunityScoringAgentOptions,
): Promise<{ output: OpportunityScoreOutput; runId: string; attempts: number }> {
  const prompt = await getPrompt('opportunity-scoring');
  return runStructuredAgent({
    db: options.db,
    llm: options.llm,
    workspaceId: options.workspaceId,
    projectId: options.projectId ?? null,
    jobId: options.jobId ?? null,
    agentName: 'opportunity-scoring',
    prompt,
    schema: OpportunityScoreOutputSchema,
    context: buildScoringContext(options.keyword),
  });
}
