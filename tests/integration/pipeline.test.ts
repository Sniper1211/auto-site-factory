import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { desc, eq } from 'drizzle-orm';
import { audits, enqueueJob, getOrCreateDefaultWorkspace, opportunities, projects } from '@asf/db';
import { MockLLMProvider, parseKeywordCsv } from '@asf/providers';
import {
  convertOpportunityToProject,
  createWorkflowContext,
  drainWorker,
  evaluateProjectReleaseGate,
  importKeywords,
  type WorkflowContext,
} from '@asf/workflow';
import { makeTestDb, type TestDb } from '../helpers/test-db';

let t: TestDb;
let ctx: WorkflowContext;
let workspaceId: string;
let keywordId: string;

const CSV = [
  'keyword,locale,country,intent,volume,cpc,difficulty,provider,provider_record_id,metrics_as_of,confidence,business_model,differentiation_notes',
  'percentage calculator,en-US,US,transactional,14800,0.85,24,sample-fixture,sample-001,2026-12-18,80,display_ads,"Three-mode calculator with shown formulas and worked examples"',
  'unit converter,en-US,US,informational,,,,sample-fixture,sample-006,2026-12-18,50,,',
].join('\n');

beforeAll(async () => {
  t = await makeTestDb();
  const ws = await getOrCreateDefaultWorkspace(t.db);
  workspaceId = ws.id;
  ctx = createWorkflowContext({
    db: t.db,
    llm: new MockLLMProvider(),
    workerId: 'integration-worker',
    siteBaseUrl: 'http://127.0.0.1:4321',
  });
  const items = parseKeywordCsv(CSV, { locale: 'en-US', country: 'US' });
  const imported = await importKeywords(t.db, workspaceId, items);
  expect(imported.imported).toBe(2);
  const [kw] = await t.db
    .select()
    .from((await import('@asf/db')).keywords)
    .where(eq((await import('@asf/db')).keywords.normalizedKeyword, 'percentage calculator'))
    .limit(1);
  keywordId = kw.id;
}, 120_000);

afterAll(async () => {
  await t.close();
});

describe('MVP closed loop (CSV → release_ready)', () => {
  it('shortlists a complete opportunity and refuses incomplete data', async () => {
    await enqueueJob(t.db, {
      workspaceId,
      type: 'score_opportunity',
      payload: { keywordId },
      idempotencyKey: 'it:score:1',
    });
    const results = await drainWorker(ctx);
    expect(results.every((r) => r.status !== 'failed')).toBe(true);

    const [opp] = await t.db
      .select()
      .from(opportunities)
      .where(eq(opportunities.keywordId, keywordId))
      .orderBy(desc(opportunities.evaluatedAt))
      .limit(1);
    expect(opp.decision).toBe('shortlist');
    expect(Number(opp.score)).toBe(75.6);

    // The row without volume/difficulty/business_model must be insufficient_data.
    const db = await import('@asf/db');
    const [incompleteKw] = await t.db
      .select()
      .from(db.keywords)
      .where(eq(db.keywords.normalizedKeyword, 'unit converter'))
      .limit(1);
    await enqueueJob(t.db, { workspaceId, type: 'score_opportunity', payload: { keywordId: incompleteKw.id } });
    await drainWorker(ctx);
    const [incompleteOpp] = await t.db
      .select()
      .from(opportunities)
      .where(eq(opportunities.keywordId, incompleteKw.id))
      .orderBy(desc(opportunities.evaluatedAt))
      .limit(1);
    expect(incompleteOpp.decision).toBe('insufficient_data');
    expect((incompleteOpp.missingData as string[]).length).toBeGreaterThan(0);
  }, 60_000);

  it('converts → builds → audits → previews → release_ready with all gates green', async () => {
    const [opp] = await t.db
      .select()
      .from(opportunities)
      .where(eq(opportunities.keywordId, keywordId))
      .orderBy(desc(opportunities.evaluatedAt))
      .limit(1);
    const converted = await convertOpportunityToProject(
      t.db,
      workspaceId,
      opp.id,
      {
        site_type: 'calculator',
        framework: 'astro',
        project_slug: 'percentage-calculator',
        approval_reason: 'Score 75.6, complete metrics, clear tool differentiation.',
        operator_name: 'Auto Site Factory Demo',
        operator_contact_url: 'https://github.com/Sniper1211/auto-site-factory/issues',
      },
      'integration-admin',
    );
    await drainWorker(ctx);
    let [project] = await t.db.select().from(projects).where(eq(projects.id, converted.project.id)).limit(1);
    expect(project.status).toBe('spec_ready');

    await enqueueJob(t.db, {
      workspaceId,
      projectId: project.id,
      type: 'build_project',
      payload: { build_version: 'mvp-it', include_content: true, create_preview: true, requested_by: 'admin', source: 'test' },
    });
    const results = await drainWorker(ctx);
    const failed = results.filter((r) => r.status === 'failed');
    expect(failed, JSON.stringify(failed)).toHaveLength(0);

    [project] = await t.db.select().from(projects).where(eq(projects.id, project.id)).limit(1);
    expect(project.status).toBe('release_ready');

    const [latestAudits] = await Promise.all([
      t.db.select().from(audits).where(eq(audits.projectId, project.id)).orderBy(desc(audits.createdAt)).limit(10),
    ]);
    for (const type of ['seo', 'geo', 'compliance']) {
      const row = latestAudits.find((a) => a.auditType === type);
      expect(row, `${type} audit exists`).toBeTruthy();
      expect(row!.decision).toBe('pass');
      expect(Number(row!.score)).toBeGreaterThanOrEqual(90);
    }
    const brief = project.brief as Record<string, any>;
    expect(brief.e2e?.passed).toBe(true);
    expect(brief.build?.success).toBe(true);

    const gate = await evaluateProjectReleaseGate(t.db, project.id);
    expect(gate.gate.allowed).toBe(true);
    expect(gate.gate.blockers).toEqual([]);

    // Any blocked audit must flip the deterministic gate closed.
    const complianceRow = latestAudits.find((a) => a.auditType === 'compliance')!;
    const report = complianceRow.report as Record<string, any>;
    await t.db
      .update(audits)
      .set({
        decision: 'block',
        report: { ...report, decision: 'block', blockers: ['COM-TEST'] },
      })
      .where(eq(audits.id, complianceRow.id));
    const blockedGate = await evaluateProjectReleaseGate(t.db, project.id);
    expect(blockedGate.gate.allowed).toBe(false);
    expect(blockedGate.gate.blockers).toContain('AUDIT_BLOCKED');
  }, 180_000);
});
