import { describe, expect, it } from 'vitest';
import { canRelease, evaluateReleaseGate, parseRobotsTxt, scoreAuditChecks } from '@asf/audit';
import { deriveAuditDecision } from '@asf/contracts';
import type { AuditCheck, ReleaseGateInput } from '@asf/contracts';

const pass: AuditCheck = { id: 'X-1', severity: 'high', status: 'pass', evidence: [] };
const failHigh: AuditCheck = { id: 'X-2', severity: 'high', status: 'fail', evidence: ['example'] };
const failMedium: AuditCheck = { id: 'X-3', severity: 'medium', status: 'fail', evidence: ['example'] };
const warn: AuditCheck = { id: 'X-4', severity: 'low', status: 'warning', evidence: ['example'] };

function baseGate(overrides: Partial<ReleaseGateInput> = {}): ReleaseGateInput {
  return {
    project: { brief: { value_proposition: 'A working tool' }, riskProfile: 'low', status: 'release_ready' },
    build: { success: true },
    e2e: { allCriticalPassed: true },
    audits: [
      { auditType: 'seo', decision: 'pass', hasCriticalOrHighIssue: false },
      { auditType: 'geo', decision: 'pass', hasCriticalOrHighIssue: false },
      { auditType: 'compliance', decision: 'pass', hasCriticalOrHighIssue: false },
    ],
    secretsScan: { findings: 0 },
    domain: { previewVerified: true },
    humanApproval: false,
    ...overrides,
  };
}

describe('audit decision derivation', () => {
  it('passes when all checks pass', () => {
    expect(deriveAuditDecision([pass]).decision).toBe('pass');
  });
  it('blocks on any high/critical failure', () => {
    const result = deriveAuditDecision([pass, failHigh]);
    expect(result.decision).toBe('block');
    expect(result.blockers).toContain('X-2');
  });
  it('requires human review on a medium failure', () => {
    expect(deriveAuditDecision([pass, failMedium]).decision).toBe('needs_human_review');
  });
  it('passes with warnings', () => {
    expect(deriveAuditDecision([pass, warn]).decision).toBe('pass_with_warnings');
  });
  it('scores 0 floor and only penalises non-passing checks', () => {
    expect(scoreAuditChecks([pass])).toBe(100);
    expect(scoreAuditChecks([pass, failHigh])).toBeLessThan(100);
    expect(scoreAuditChecks([failHigh, failHigh, failHigh, failHigh, failHigh, failHigh])).toBe(10);
  });
});

describe('release gate (PRD Appendix B)', () => {
  it('allows a fully green low-risk project', () => {
    expect(canRelease(baseGate())).toEqual({ allowed: true, blockers: [], checks: expect.any(Array) });
  });

  it('blocks the exact listed failure conditions', () => {
    expect(canRelease(baseGate({ build: { success: false } })).blockers).toContain('BUILD_FAILED');
    expect(canRelease(baseGate({ e2e: { allCriticalPassed: false } })).blockers).toContain('E2E_FAILED');
    expect(canRelease(baseGate({ secretsScan: { findings: 1 } })).blockers).toContain('SECRET_DETECTED');
    expect(canRelease(baseGate({ domain: { previewVerified: false } })).blockers).toContain('PREVIEW_NOT_VERIFIED');
    expect(
      canRelease(baseGate({ project: { brief: {}, riskProfile: 'low', status: 'release_ready' } })).blockers,
    ).toContain('VALUE_PROPOSITION_MISSING');
  });

  it('blocks when any audit decision is block or has high/critical issue', () => {
    const blocked = baseGate({
      audits: [
        { auditType: 'seo', decision: 'pass', hasCriticalOrHighIssue: false },
        { auditType: 'geo', decision: 'pass', hasCriticalOrHighIssue: false },
        { auditType: 'compliance', decision: 'block', hasCriticalOrHighIssue: true },
      ],
    });
    const result = canRelease(blocked);
    expect(result.allowed).toBe(false);
    expect(result.blockers).toContain('AUDIT_BLOCKED');
    expect(result.blockers).toContain('HIGH_RISK_ISSUE');
  });

  it('blocks when any of the three audits is missing', () => {
    const incomplete = baseGate({
      audits: [
        { auditType: 'seo', decision: 'pass', hasCriticalOrHighIssue: false },
        { auditType: 'geo', decision: 'pass', hasCriticalOrHighIssue: false },
      ],
    });
    expect(canRelease(incomplete).blockers).toContain('AUDIT_MISSING');
  });

  it('requires human approval for medium+ risk', () => {
    const medium = baseGate({
      project: { brief: { value_proposition: 'x' }, riskProfile: 'medium', status: 'release_ready' },
    });
    expect(canRelease(medium).blockers).toContain('HUMAN_APPROVAL_REQUIRED');
    expect(canRelease({ ...medium, humanApproval: true }).allowed).toBe(true);
  });

  it('rejects malformed input in evaluateReleaseGate', () => {
    expect(() => evaluateReleaseGate({} as ReleaseGateInput)).toThrow();
  });
});

describe('robots.txt parsing', () => {
  it('parses user-agent groups and disallow-all correctly', () => {
    const text = [
      'User-agent: *',
      'Allow: /',
      '',
      'User-agent: GPTBot',
      'Disallow: /',
      '',
      'User-agent: OAI-SearchBot',
      'Allow: /',
      '',
      'Sitemap: https://example.com/sitemap.xml',
    ].join('\n');
    const groups = parseRobotsTxt(text);
    expect(groups.find((g) => g.agents.includes('gptbot'))?.rules).toContainEqual({ type: 'disallow', value: '/' });
    expect(groups.find((g) => g.agents.includes('oai-searchbot'))?.rules).toContainEqual({ type: 'allow', value: '/' });
  });
});
