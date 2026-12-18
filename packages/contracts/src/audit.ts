import { z } from 'zod';
import { AuditDecisionSchema, AuditTypeSchema, CheckStatusSchema, SeveritySchema } from './enums';

export const AuditCheckSchema = z.object({
  id: z.string().min(1),
  title: z.string().optional(),
  severity: SeveritySchema,
  status: CheckStatusSchema,
  evidence: z.array(z.string()).default([]),
  remediation: z.string().optional(),
});
export type AuditCheck = z.infer<typeof AuditCheckSchema>;

export const AuditResultSchema = z.object({
  auditType: AuditTypeSchema,
  decision: AuditDecisionSchema,
  score: z.number().min(0).max(100).nullable(),
  checks: z.array(AuditCheckSchema),
  blockers: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([]),
  rulesetVersion: z.string().min(1),
  summary: z.string().optional(),
  metrics: z.record(z.string(), z.unknown()).default({}),
});
export type AuditResult = z.infer<typeof AuditResultSchema>;

/** Any failed high/critical check blocks; failed medium requires human review. */
export function deriveAuditDecision(checks: AuditCheck[]): {
  decision: z.infer<typeof AuditDecisionSchema>;
  blockers: string[];
  warnings: string[];
} {
  const blockers: string[] = [];
  const warnings: string[] = [];
  let needsReview = false;
  for (const check of checks) {
    if (check.status === 'fail') {
      if (check.severity === 'high' || check.severity === 'critical') blockers.push(check.id);
      else if (check.severity === 'medium') needsReview = true;
      else warnings.push(check.id);
    } else if (check.status === 'warning') {
      warnings.push(check.id);
      if (check.severity === 'high' || check.severity === 'critical') needsReview = true;
    }
  }
  let decision: z.infer<typeof AuditDecisionSchema> = 'pass';
  if (blockers.length > 0) decision = 'block';
  else if (needsReview) decision = 'needs_human_review';
  else if (warnings.length > 0) decision = 'pass_with_warnings';
  return { decision, blockers, warnings };
}

export function hasBlockingIssue(result: AuditResult): boolean {
  return result.decision === 'block' || result.checks.some((c) => c.status === 'fail' && (c.severity === 'high' || c.severity === 'critical'));
}

export function hasCriticalOrHighIssue(result: AuditResult): boolean {
  return result.checks.some(
    (c) => (c.status === 'fail' || c.status === 'warning') && (c.severity === 'high' || c.severity === 'critical'),
  );
}

export const GateCheckSchema = z.object({
  code: z.string(),
  passed: z.boolean(),
  detail: z.string().optional(),
});
export const GateResultSchema = z.object({
  allowed: z.boolean(),
  blockers: z.array(z.string()),
  checks: z.array(GateCheckSchema).default([]),
});
export type GateResult = z.infer<typeof GateResultSchema>;

export const ReleaseGateInputSchema = z.object({
  project: z.object({
    brief: z.record(z.string(), z.unknown()),
    riskProfile: z.enum(['low', 'medium', 'high', 'critical']),
    status: z.string(),
  }),
  build: z.object({ success: z.boolean(), detail: z.string().optional() }),
  e2e: z.object({ allCriticalPassed: z.boolean() }),
  audits: z.array(
    z.object({
      auditType: z.string(),
      decision: z.enum(['pass', 'pass_with_warnings', 'needs_human_review', 'block']),
      hasCriticalOrHighIssue: z.boolean(),
    }),
  ),
  secretsScan: z.object({ findings: z.number().int().nonnegative() }),
  domain: z.object({ previewVerified: z.boolean() }),
  humanApproval: z.boolean().optional(),
});
export type ReleaseGateInput = z.infer<typeof ReleaseGateInputSchema>;

export function canRelease(input: z.infer<typeof ReleaseGateInputSchema>): GateResult {
  const blockers: string[] = [];
  const checks: Array<{ code: string; passed: boolean; detail?: string }> = [];
  const add = (code: string, passed: boolean, detail?: string) => {
    checks.push({ code, passed, detail });
    if (!passed) blockers.push(code);
  };
  add('VALUE_PROPOSITION_MISSING', Boolean(input.project.brief.value_proposition), 'brief.value_proposition');
  add('BUILD_FAILED', input.build.success, input.build.detail);
  add('E2E_FAILED', input.e2e.allCriticalPassed);
  add('AUDIT_BLOCKED', !input.audits.some((a) => a.decision === 'block'));
  add('HIGH_RISK_ISSUE', !input.audits.some((a) => a.hasCriticalOrHighIssue));
  add('AUDIT_MISSING', ['seo', 'geo', 'compliance'].every((t) => input.audits.some((a) => a.auditType === t)));
  add('SECRET_DETECTED', input.secretsScan.findings === 0, `findings=${input.secretsScan.findings}`);
  add('PREVIEW_NOT_VERIFIED', input.domain.previewVerified);
  add(
    'HUMAN_APPROVAL_REQUIRED',
    input.project.riskProfile === 'low' || Boolean(input.humanApproval),
    `risk=${input.project.riskProfile}`,
  );
  add(
    'AUDIT_REVIEW_REQUIRED',
    !input.audits.some((a) => a.decision === 'needs_human_review') || Boolean(input.humanApproval),
  );
  return { allowed: blockers.length === 0, blockers, checks };
}

/** Public crawl policy check shared by the audit and robots.txt generation. */
export const ROBOTS_POLICY_DEFAULT = {
  allow_googlebot: true,
  allow_bingbot: true,
  allow_oai_searchbot: true,
  allow_gptbot: false,
};
