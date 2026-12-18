import { describe, expect, it } from 'vitest';
import {
  HARD_REJECT_FLAGS,
  OPPORTUNITY_WEIGHTS,
  OpportunityScoreOutputSchema,
  calculateOpportunityScore,
  resolveOpportunityDecision,
  type Subscores,
} from '@asf/contracts';

const perfect: Subscores = {
  demand: 100,
  competitionEase: 100,
  monetization: 100,
  differentiation: 100,
  geoPotential: 100,
  costEfficiency: 100,
};

const demoSubscores: Subscores = {
  demand: 80,
  competitionEase: 76,
  monetization: 70,
  differentiation: 78,
  geoPotential: 72,
  costEfficiency: 82,
};

describe('opportunity score weights (PRD §5.2)', () => {
  it('weights sum to exactly 1', () => {
    const sum = Object.values(OPPORTUNITY_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
  });

  it('uses 20/20/25/20/10/5', () => {
    expect(OPPORTUNITY_WEIGHTS).toEqual({
      demand: 0.2,
      competitionEase: 0.2,
      monetization: 0.25,
      differentiation: 0.2,
      geoPotential: 0.1,
      costEfficiency: 0.05,
    });
  });

  it('returns 100 when all subscores are 100', () => {
    expect(calculateOpportunityScore(perfect)).toBe(100);
  });

  it('matches the demo fixture score 75.60', () => {
    expect(calculateOpportunityScore(demoSubscores)).toBe(75.6);
  });

  it('is not just 100 - KD: competitionEase is its own 0-100 subscore', () => {
    const low = calculateOpportunityScore({ ...demoSubscores, competitionEase: 0 });
    const high = calculateOpportunityScore({ ...demoSubscores, competitionEase: 100 });
    expect(high - low).toBeCloseTo(20, 8);
  });
});

describe('opportunity decision thresholds', () => {
  it('shortlists at >= 70 with complete data', () => {
    expect(resolveOpportunityDecision({ score: 70, missingData: [], riskFlags: [] })).toBe('shortlist');
    expect(resolveOpportunityDecision({ score: 75.6, missingData: [], riskFlags: [] })).toBe('shortlist');
  });
  it('holds 55–69.99', () => {
    expect(resolveOpportunityDecision({ score: 69.99, missingData: [], riskFlags: [] })).toBe('hold');
    expect(resolveOpportunityDecision({ score: 55, missingData: [], riskFlags: [] })).toBe('hold');
  });
  it('rejects < 55', () => {
    expect(resolveOpportunityDecision({ score: 54.99, missingData: [], riskFlags: [] })).toBe('reject');
  });
  it('never auto-shortlists when core data is missing, even at score 100', () => {
    expect(resolveOpportunityDecision({ score: 100, missingData: ['monthly_search_volume'], riskFlags: [] })).toBe(
      'insufficient_data',
    );
  });
  it('hard-rejects trademark/illegal flags even at score 100', () => {
    for (const flag of HARD_REJECT_FLAGS) {
      expect(resolveOpportunityDecision({ score: 100, missingData: [], riskFlags: [flag] })).toBe('reject');
    }
  });
  it('holds when a needs_review flag is present', () => {
    expect(resolveOpportunityDecision({ score: 88, missingData: [], riskFlags: ['needs_review:regulated_category'] })).toBe('hold');
  });
});

describe('OpportunityScoreOutputSchema', () => {
  const base = {
    score: 75.6,
    subscores: demoSubscores,
    rationale: 'Deterministic mock rubric with supplied metrics only.',
    business_model: ['display_ads'],
    estimated_build_scope: { summary: 'controlled template', pages: 6, features: ['percentage-of'] },
    risk_flags: [],
    missing_data: [],
    decision: 'shortlist' as const,
  };

  it('accepts a consistent weighted result', () => {
    const parsed = OpportunityScoreOutputSchema.safeParse(base);
    expect(parsed.success).toBe(true);
  });

  it('rejects a score that does not match the weighted subscores', () => {
    const parsed = OpportunityScoreOutputSchema.safeParse({ ...base, score: 90 });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.some((i) => /weighted subscores/.test(i.message))).toBe(true);
  });

  it('rejects shortlist when data is missing or hard-rejected', () => {
    expect(
      OpportunityScoreOutputSchema.safeParse({ ...base, decision: 'shortlist', missing_data: ['x'] }).success,
    ).toBe(false);
    expect(
      OpportunityScoreOutputSchema.safeParse({
        ...base,
        decision: 'shortlist',
        risk_flags: ['trademark_impersonation'],
      }).success,
    ).toBe(false);
  });

  it('rejects scores outside 0-100', () => {
    expect(OpportunityScoreOutputSchema.safeParse({ ...base, score: 101, subscores: perfect }).success).toBe(false);
  });
});
