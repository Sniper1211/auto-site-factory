/**
 * Re-checks the persisted demo report as an acceptance gate.
 * Run after `npm run demo`.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { findRepoRoot } from '@asf/shared';

const root = findRepoRoot();
const report = JSON.parse(await readFile(path.join(root, 'docs', 'demo-run.json'), 'utf8')) as {
  project?: { status?: string; e2e?: { passed?: boolean }; build?: { success?: boolean } };
  audits?: Record<string, { decision?: string; score?: string | number } | null>;
  gate?: { allowed?: boolean; blockers?: string[] } | null;
  opportunities?: Array<{ decision: string }>;
  jobs?: Array<{ status: string }>;
  agentRuns?: Array<{ outputValid: boolean }>;
};

const checks: Array<[string, boolean, string]> = [
  ['project status = release_ready', report.project?.status === 'release_ready', String(report.project?.status)],
  ['build success', report.project?.build?.success === true, JSON.stringify(report.project?.build?.success)],
  ['E2E passed', report.project?.e2e?.passed === true, JSON.stringify(report.project?.e2e?.passed)],
  ['SEO audit pass', report.audits?.seo?.decision === 'pass', JSON.stringify(report.audits?.seo)],
  ['GEO audit pass', report.audits?.geo?.decision === 'pass', JSON.stringify(report.audits?.geo)],
  ['Compliance audit pass', report.audits?.compliance?.decision === 'pass', JSON.stringify(report.audits?.compliance)],
  ['release gate allowed', report.gate?.allowed === true, JSON.stringify(report.gate?.blockers)],
  ['an insufficient_data opportunity exists', Boolean(report.opportunities?.some((o) => o.decision === 'insufficient_data')), ''],
  ['no failed jobs', !report.jobs?.some((j) => j.status === 'failed'), ''],
  ['all agent outputs schema-valid', (report.agentRuns ?? []).every((r) => r.outputValid === true), ''],
];

let failed = 0;
for (const [name, ok, detail] of checks) {
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed += 1;
}
if (failed > 0) {
  console.error(`\n${failed} acceptance check(s) failed`);
  process.exit(1);
}
console.log('\nDemo acceptance checks passed.');
