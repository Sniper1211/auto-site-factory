import {
  deriveAuditDecision,
  type AuditCheck,
  type AuditResult,
  type AuditType,
  type CheckStatus,
  type Severity,
} from '@asf/contracts';

export const AUDIT_RULESET_VERSION = '2026-12-18.1';

/** Every check is weighted by severity; repeated failures simply accumulate. */
export function scoreAuditChecks(checks: AuditCheck[]): number {
  let score = 100;
  for (const c of checks) {
    if (c.status === 'fail') {
      score -= c.severity === 'critical' ? 25 : c.severity === 'high' ? 15 : c.severity === 'medium' ? 8 : 3;
    } else if (c.status === 'warning') {
      score -= c.severity === 'high' || c.severity === 'critical' ? 5 : 2;
    }
  }
  return Math.max(0, Math.min(100, Math.round(score * 100) / 100));
}

export function buildAuditResult(
  auditType: AuditType,
  checks: AuditCheck[],
  extra: { summary?: string; metrics?: Record<string, unknown> } = {},
): AuditResult {
  const { decision, blockers, warnings } = deriveAuditDecision(checks);
  return {
    auditType,
    decision,
    score: scoreAuditChecks(checks),
    checks,
    blockers,
    warnings,
    rulesetVersion: AUDIT_RULESET_VERSION,
    summary: extra.summary,
    metrics: extra.metrics ?? {},
  };
}

export function makeCheck(
  id: string,
  title: string,
  severity: Severity,
  status: CheckStatus,
  evidence: string[],
  remediation?: string,
): AuditCheck {
  return { id, title, severity, status, evidence, ...(remediation ? { remediation } : {}) };
}

export function listEvidence(items: string[], max = 5): string[] {
  if (items.length <= max) return items;
  return [...items.slice(0, max), `… 以及另外 ${items.length - max} 项`];
}
