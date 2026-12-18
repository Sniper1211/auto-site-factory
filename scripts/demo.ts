/**
 * End-to-end offline demo of the Auto Site Factory MVP pipeline:
 *   keyword CSV → score → shortlist → convert → SiteSpec → build → SEO/GEO/compliance
 *   audits → preview smoke + Playwright E2E → release_ready → deterministic gate.
 *
 * Uses a fresh PGlite database under .data/demo-pglite and the deterministic
 * mock LLM provider (no external account is touched and no model output is
 * pretended to come from a real provider).
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { and, desc, eq } from 'drizzle-orm';
import {
  agentRuns,
  audits,
  createPgliteDatabase,
  databaseFromEnv,
  enqueueJob,
  getOrCreateDefaultWorkspace,
  jobs,
  keywords as keywordsTable,
  opportunities,
  projects,
  runMigrations,
} from '@asf/db';
import { parseKeywordCsv } from '@asf/providers';
import { findRepoRoot, formatTaipei } from '@asf/shared';
import {
  convertOpportunityToProject,
  createWorkflowContext,
  drainWorker,
  evaluateProjectReleaseGate,
  importKeywords,
} from '@asf/workflow';
import { loadLocalEnv } from './env';

loadLocalEnv();
process.env.LLM_PROVIDER = 'mock';
process.env.LLM_API_KEY = '';

const root = findRepoRoot();
const useDatabaseUrl = process.env.DEMO_USE_DATABASE_URL === '1' && Boolean(process.env.DATABASE_URL);
let handle;
if (useDatabaseUrl) {
  handle = await databaseFromEnv();
  console.log('Using DATABASE_URL (PostgreSQL) for demo pipeline');
} else {
  const dataDir = path.join(root, '.data', 'demo-pglite');
  if (!dataDir.startsWith(path.join(root, '.data') + path.sep)) throw new Error('unsafe demo data path');
  await rm(dataDir, { recursive: true, force: true });
  await mkdir(path.dirname(dataDir), { recursive: true });
  handle = await createPgliteDatabase(dataDir);
}
const db = handle.db;

const operatorName = process.env.OPERATOR_NAME ?? 'Auto Site Factory Demo';
const operatorContactUrl =
  process.env.OPERATOR_CONTACT_URL ?? 'https://github.com/Sniper1211/auto-site-factory/issues';
const siteBaseUrl = (process.env.ASF_SITE_BASE_URL ?? 'http://127.0.0.1:4321').replace(/\/+$/, '');
const log: Array<{ step: string; at: string; detail: unknown }> = [];

try {
  await runMigrations(db, handle.execRaw);
  const workspace = await getOrCreateDefaultWorkspace(db);
  const ctx = createWorkflowContext({ db, siteBaseUrl, workerId: 'demo-worker' });

  // 1) Import the CSV fixture
  const csv = await readFile(path.join(root, 'tests', 'fixtures', 'keywords.csv'), 'utf8');
  const items = parseKeywordCsv(csv, { locale: 'en-US', country: 'US' });
  const imported = await importKeywords(db, workspace.id, items);
  log.push({ step: 'import_keywords', at: new Date().toISOString(), detail: { imported: imported.imported, skipped: imported.skipped, errors: imported.errors } });
  console.log(`1. imported ${imported.imported} keywords (skipped ${imported.skipped})`);

  const [keyword] = await db
    .select()
    .from(keywordsTable)
    .where(and(eq(keywordsTable.workspaceId, workspace.id), eq(keywordsTable.normalizedKeyword, 'percentage calculator')))
    .limit(1);
  if (!keyword) throw new Error('demo keyword missing');

  // 2) Score the chosen keyword (queue → worker → mock scoring agent)
  await enqueueJob(db, {
    workspaceId: workspace.id,
    type: 'score_opportunity',
    payload: { keywordId: keyword.id },
    priority: 90,
    idempotencyKey: 'demo:score:percentage-calculator',
  });
  const scoreRuns = await drainWorker(ctx);
  const [opportunity] = await db
    .select()
    .from(opportunities)
    .where(eq(opportunities.keywordId, keyword.id))
    .orderBy(desc(opportunities.evaluatedAt))
    .limit(1);
  if (!opportunity) throw new Error('score did not create an opportunity');
  log.push({ step: 'score', at: new Date().toISOString(), detail: { runs: scoreRuns.map((r) => r.status), decision: opportunity.decision, score: opportunity.score } });
  console.log(`2. scored: decision=${opportunity.decision} score=${opportunity.score}`);

  // Score every imported keyword too (shows hold / insufficient_data gates in the report)
  for (const kw of await db.select().from(keywordsTable).where(eq(keywordsTable.workspaceId, workspace.id))) {
    if (kw.id === keyword.id) continue;
    await enqueueJob(db, {
      workspaceId: workspace.id,
      type: 'score_opportunity',
      payload: { keywordId: kw.id },
      priority: 90,
      idempotencyKey: `demo:score:${kw.id}`,
    });
  }
  await drainWorker(ctx);
  const allOpps = await db.select().from(opportunities).orderBy(desc(opportunities.evaluatedAt));

  if (opportunity.decision !== 'shortlist') throw new Error(`expected shortlist, got ${opportunity.decision}`);

  // 3) Convert shortlisted opportunity to a project (queues the architect)
  const converted = await convertOpportunityToProject(
    db,
    workspace.id,
    opportunity.id,
    {
      site_type: 'calculator',
      framework: 'astro',
      project_slug: 'percentage-calculator',
      approval_reason: 'Opportunity score above threshold; complete metrics and working-tool differentiation.',
      operator_name: operatorName,
      operator_contact_url: operatorContactUrl,
    },
    'demo-admin',
  );
  log.push({ step: 'convert', at: new Date().toISOString(), detail: { projectId: converted.project.id, jobId: converted.job.id } });
  console.log(`3. converted to project ${converted.project.id}`);

  // 4) Worker: architect → spec_ready
  await drainWorker(ctx);
  let [project] = await db.select().from(projects).where(eq(projects.id, converted.project.id)).limit(1);
  console.log(`4. after architect: status=${project.status}`);
  if (project.status !== 'spec_ready') throw new Error(`expected spec_ready, got ${project.status}`);

  // 5) Build → audits → preview → E2E → release_ready
  await enqueueJob(db, {
    workspaceId: workspace.id,
    projectId: project.id,
    type: 'build_project',
    payload: {
      build_version: 'mvp-1',
      include_content: true,
      create_preview: true,
      requested_by: 'admin',
      source: 'demo',
    },
    priority: 80,
    idempotencyKey: `demo:build:${project.id}`,
  });
  const buildRuns = await drainWorker(ctx);
  log.push({ step: 'build_pipeline', at: new Date().toISOString(), detail: buildRuns.map((r) => ({ type: r.type, status: r.status, error: r.error })) });
  [project] = await db.select().from(projects).where(eq(projects.id, project.id)).limit(1);
  console.log(`5. after build/preview: status=${project.status}`);

  const latestAudits = await db.select().from(audits).where(eq(audits.projectId, project.id)).orderBy(desc(audits.createdAt));
  const auditSummary: Record<string, unknown> = {};
  for (const type of ['seo', 'geo', 'compliance'] as const) {
    const row = latestAudits.find((a) => a.auditType === type);
    auditSummary[type] = row
      ? {
          id: row.id,
          decision: row.decision,
          score: row.score,
          blockers: (row.report as { blockers?: string[] }).blockers ?? [],
          rulesetVersion: row.rulesetVersion,
        }
      : null;
  }

  const gate = project.status === 'release_ready' ? await evaluateProjectReleaseGate(db, project.id) : null;
  console.log(`6. gate: ${gate ? JSON.stringify({ allowed: gate.gate.allowed, blockers: gate.gate.blockers }) : 'not evaluated'}`);

  const runRows = await db.select().from(agentRuns).where(eq(agentRuns.workspaceId, workspace.id));
  const jobRows = await db.select().from(jobs).where(eq(jobs.workspaceId, workspace.id));
  const cost = runRows.reduce((sum, r) => sum + Number(r.estimatedCost ?? 0), 0);

  const report = {
    generatedAt: new Date().toISOString(),
    generatedAtTaipei: formatTaipei(new Date()),
    environment: {
      database: 'pglite (file)',
      llmProvider: ctx.llm.name,
      model: ctx.llm.defaultModel,
      note: 'Demo uses deterministic mock provider and synthetic sample-fixture keyword metrics.',
    },
    workspace: { id: workspace.id, slug: workspace.slug },
    imported: { imported: imported.imported, skipped: imported.skipped },
    opportunities: allOpps.map((o) => ({
      id: o.id,
      keywordId: o.keywordId,
      decision: o.decision,
      score: o.score,
      missingData: o.missingData,
      riskFlags: o.riskFlags,
    })),
    project: {
      id: project.id,
      slug: project.slug,
      name: project.name,
      status: project.status,
      siteType: project.siteType,
      framework: project.framework,
      riskProfile: project.riskProfile,
      siteBaseUrl,
      build: (project.brief as { build?: unknown }).build,
      e2e: (project.brief as { e2e?: unknown }).e2e,
    },
    audits: auditSummary,
    gate: gate ? { allowed: gate.gate.allowed, blockers: gate.gate.blockers, checks: gate.gate.checks } : null,
    jobs: jobRows.map((j) => ({ id: j.id, type: j.type, status: j.status, attempts: j.attempts, errorCode: j.errorCode })),
    agentRuns: runRows.map((r) => ({
      id: r.id,
      agent: r.agentName,
      provider: r.modelProvider,
      model: r.modelName,
      promptVersion: r.promptVersion,
      status: r.status,
      outputValid: r.outputValid,
      durationMs: r.durationMs,
    })),
    estimatedCostUsd: cost,
    steps: log,
  };

  const outPath = path.join(root, 'docs', 'demo-run.json');
  await writeFile(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  console.log(`\nDemo report → ${outPath}`);
  console.log(`FINAL: status=${project.status} audits=${JSON.stringify(auditSummary)}`);
  if (project.status === 'release_ready' && gate && gate.gate.allowed) {
    console.log('SUCCESS: release gate allowed (ready for admin PR/release step).');
  } else {
    process.exitCode = 1;
    console.error('DEMO DID NOT REACH release_ready. Check docs/demo-run.json and job errors.');
    for (const j of jobRows.filter((j) => j.status === 'failed')) console.error('FAILED JOB', j.type, j.errorCode, j.errorMessage);
  }
} finally {
  await handle.close();
}
