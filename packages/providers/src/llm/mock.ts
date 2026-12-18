import { normalizeKeyword, sha256Hex } from '@asf/shared';
import {
  calculateOpportunityScore,
  resolveOpportunityDecision,
  type OpportunityScoreOutput,
  type Subscores,
} from '@asf/contracts';
import { LLMProviderError, type GenerateObjectInput, type LLMProvider } from './types';

function numOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function strArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/**
 * Deterministic offline stand-in for a real model. It never invents search
 * volumes: demand/competition scores come only from metrics present in context.
 * Every run recorded with this provider is explicitly labelled provider=mock.
 */
export class MockLLMProvider implements LLMProvider {
  name = 'mock';
  defaultModel = 'mock-deterministic-v1';

  async generateObject<T>(input: GenerateObjectInput): Promise<{ object: T; usage: { inputTokens: number; outputTokens: number } }> {
    const agent = input.metadata.agentName;
    let object: unknown;
    if (agent === 'keyword-research') object = this.keywordResearch(input.context ?? {});
    else if (agent === 'opportunity-scoring') object = this.opportunityScoring(input.context ?? {});
    else {
      throw new LLMProviderError('MOCK_UNSUPPORTED', `MockLLMProvider has no deterministic response for agent ${agent}`, {
        retryable: false,
      });
    }
    const json = JSON.stringify(object);
    return {
      object: object as T,
      usage: { inputTokens: Math.ceil(input.prompt.length / 4), outputTokens: Math.ceil(json.length / 4) },
    };
  }

  private keywordResearch(context: Record<string, unknown>): {
    keywords: Array<Record<string, unknown>>;
  } {
    const seeds = strArray(context.seeds);
    const locale = typeof context.locale === 'string' ? context.locale : 'en-US';
    const country = typeof context.country === 'string' ? context.country : 'US';
    const max = typeof context.maxSuggestions === 'number' ? context.maxSuggestions : 20;
    const suffixes = ['', ' calculator', ' formula', ' examples'];
    const out: Array<Record<string, unknown>> = [];
    const seen = new Set<string>();
    for (const seed of seeds) {
      for (const suffix of suffixes) {
        const keyword = suffix ? `${seed.replace(/ calculator$/i, '')}${suffix}` : seed;
        const normalized = normalizeKeyword(keyword);
        if (!normalized || seen.has(normalized)) continue;
        seen.add(normalized);
        out.push({
          keyword,
          normalized_keyword: normalized,
          intent: 'informational',
          locale,
          country,
          volume: null,
          cpc: null,
          difficulty: null,
          page_type: 'tool',
          user_task: `Find a reliable answer for "${keyword}" using a working calculator.`,
          serp_gap: null,
          evidence_ids: [],
          confidence: 30,
          warnings: ['generated_by_mock:no_metric_provider_configured'],
        });
        if (out.length >= max) return { keywords: out };
      }
    }
    return { keywords: out };
  }

  /**
   * Heuristic rubric (documented in docs/MVP_REPORT.md). This is a deterministic
   * mock — not a claim of market truth. Any missing core data yields
   * insufficient_data through resolveOpportunityDecision().
   */
  private opportunityScoring(context: Record<string, unknown>): OpportunityScoreOutput {
    const volume = numOrNull(context.volume);
    const difficulty = numOrNull(context.difficulty);
    const businessModels = strArray(context.business_model);
    const differentiation = typeof context.differentiation_notes === 'string' ? context.differentiation_notes : '';
    const intent = typeof context.intent === 'string' ? context.intent : 'mixed';
    const siteType = typeof context.site_type === 'string' ? context.site_type : '';
    const extraRisk = strArray(context.risk_flags);

    const missing_data: string[] = [];
    if (volume === null) missing_data.push('monthly_search_volume');
    if (difficulty === null) missing_data.push('competition_difficulty');
    if (businessModels.length === 0) missing_data.push('monetization_path');

    const demand =
      volume === null ? 0 : volume >= 100_000 ? 95 : volume >= 10_000 ? 80 : volume >= 1_000 ? 65 : volume >= 100 ? 50 : 35;
    const competitionEase = difficulty === null ? 0 : Math.round((100 - difficulty) * 100) / 100;

    const monetizationByModel: Record<string, number> = {
      display_ads: 70,
      ads: 70,
      affiliate: 75,
      subscription: 80,
      lead_gen: 65,
      ecommerce: 78,
      donations: 40,
    };
    const monetization = businessModels.length
      ? Math.max(...businessModels.map((m) => monetizationByModel[m.toLowerCase()] ?? 0))
      : 0;

    const riskFlags = [...extraRisk];
    let differentiationScore: number;
    if (differentiation.trim().length >= 20) differentiationScore = 78;
    else {
      differentiationScore = 45;
      riskFlags.push('needs_review:differentiation_unclear');
    }

    const geoPotential = intent === 'informational' ? 80 : intent === 'transactional' ? 72 : intent === 'commercial' ? 70 : 60;
    const costEfficiency = siteType === 'calculator' || siteType === 'tool' ? 82 : 68;

    const subscores: Subscores = {
      demand,
      competitionEase,
      monetization,
      differentiation: differentiationScore,
      geoPotential,
      costEfficiency,
    };
    const score = calculateOpportunityScore(subscores);
    const decision = resolveOpportunityDecision({ score, missingData: missing_data, riskFlags });

    return {
      score,
      subscores,
      rationale:
        `Deterministic mock rubric: volume=${volume ?? 'missing'}, difficulty=${difficulty ?? 'missing'}, ` +
        `business models=${businessModels.join('|') || 'missing'}, intent=${intent}. ` +
        'Scores reflect only the supplied inputs; no external data was fetched.',
      business_model: businessModels,
      estimated_build_scope: {
        summary: 'Controlled Astro template with one working client-side calculator and supporting pages.',
        pages: 6,
        features: ['percentage-of', 'what-percent', 'percentage-change'],
      },
      risk_flags: Array.from(new Set(riskFlags)),
      missing_data,
      decision,
    };
  }
}

export function mixSeed(...parts: string[]): string {
  return parts.join('|');
}

export async function hashInput(input: unknown): Promise<string> {
  return sha256Hex(JSON.stringify(input));
}
