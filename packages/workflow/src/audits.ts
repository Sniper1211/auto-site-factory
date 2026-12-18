import { createHash } from 'node:crypto';
import path from 'node:path';
import { and, desc, eq } from 'drizzle-orm';
import { resolveProjectConfig, type AuditResult, type SiteSpec } from '@asf/contracts';
import { canonicalFor } from '@asf/shared';
import {
  collectSiteSnapshot,
  evaluateReleaseGate,
  probeSiteHttp,
  runComplianceAudit,
  runGeoAudit,
  runSeoAudit,
  type SiteSnapshot,
} from '@asf/audit';
import {
  audits,
  evidences,
  keywords as keywordsTable,
  pages as pagesTable,
  deployments,
  projects,
  type Database,
  type Project,
} from '@asf/db';
import type { GateResult } from '@asf/contracts';
import type { WorkflowContext } from './context';
import { startStaticServer } from './local-preview';

export interface AuditedResults {
  seo: AuditResult;
  geo: AuditResult;
  compliance: AuditResult;
}

export interface PersistedAudits extends AuditedResults {
  ids: { seo: string; geo: string; compliance: string };
  blockers: string[];
}

export function deterministicUuid(seed: string): string {
  const hex = createHash('sha256').update(seed).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function getProjectSpec(project: Project): SiteSpec | null {
  const brief = (project.brief ?? {}) as Record<string, unknown>;
  return (brief.spec as SiteSpec | undefined) ?? null;
}

/** Upsert page metadata + evidence records from the approved SiteSpec. */
export async function syncPagesFromSpec(
  db: Database,
  project: Project,
  spec: SiteSpec,
  snapshot?: SiteSnapshot,
): Promise<void> {
  const pageByPath = new Map((snapshot?.pages ?? []).map((p) => [p.urlPath, p]));

  await db.delete(evidences).where(eq(evidences.projectId, project.id));
  const evidenceIdMap = new Map<string, string>();
  for (const e of spec.evidences ?? []) {
    const id = deterministicUuid(`${project.id}:${e.id}`);
    evidenceIdMap.set(e.id, id);
    await db.insert(evidences).values({
      id,
      workspaceId: project.workspaceId,
      projectId: project.id,
      sourceType: e.sourceType,
      sourceTitle: e.sourceTitle,
      sourceUrl: e.sourceUrl ?? null,
      publisher: e.publisher ?? null,
      author: e.author ?? null,
      publishedAt: e.publishedAt ? new Date(e.publishedAt) : null,
      accessedAt: e.accessedAt ? new Date(e.accessedAt) : new Date(),
      supportsClaim: e.supportsClaim,
      excerptHash: e.excerptHash ?? null,
      licenseNote: e.licenseNote ?? null,
      reliabilityLevel: e.reliabilityLevel,
      metadata: { specEvidenceId: e.id },
    });
  }

  for (const p of spec.pages) {
    const snap = pageByPath.get(p.slug);
    const contentHash = snap ? createHash('sha256').update(snap.html).digest('hex') : null;
    const distFile = p.slug === '/' ? 'index.html' : `${p.slug.slice(1)}/index.html`;
    const briefObj = (project.brief ?? {}) as Record<string, unknown>;
    const baseForCanonical = snapshot?.baseUrl ?? (typeof briefObj.site_url === 'string' ? briefObj.site_url : '');
    const values = {
      workspaceId: project.workspaceId,
      projectId: project.id,
      slug: p.slug,
      pageType: p.pageType,
      locale: p.locale,
      title: p.title,
      metaDescription: p.metaDescription,
      h1: p.h1,
      canonicalUrl: baseForCanonical ? canonicalFor(baseForCanonical, p.slug) : null,
      indexingPolicy: p.indexingPolicy,
      contentPath: `sites/${project.slug}/dist/${distFile}`,
      contentHash,
      targetKeywords: p.targetKeywords,
      evidenceIds: p.evidence.map((e) => evidenceIdMap.get(e.evidenceId) ?? e.evidenceId),
      schemaTypes: p.schemaTypes,
      lastReviewedAt: spec.pages.length ? new Date() : null,
    };
    await db
      .insert(pagesTable)
      .values(values)
      .onConflictDoUpdate({
        target: [pagesTable.projectId, pagesTable.slug, pagesTable.locale],
        set: {
          pageType: values.pageType,
          title: values.title,
          metaDescription: values.metaDescription,
          h1: values.h1,
          canonicalUrl: values.canonicalUrl,
          indexingPolicy: values.indexingPolicy,
          contentPath: values.contentPath,
          contentHash: values.contentHash,
          targetKeywords: values.targetKeywords,
          evidenceIds: values.evidenceIds,
          schemaTypes: values.schemaTypes,
          updatedAt: new Date(),
        },
      });
  }
}

/** Persist the three audit results and update page audit status. */
export async function persistAuditResults(
  db: Database,
  project: Project,
  results: AuditedResults,
): Promise<PersistedAudits> {
  const ids = { seo: '', geo: '', compliance: '' };
  const allBlockers: string[] = [];
  const order: Array<['seo' | 'geo' | 'compliance', AuditResult]> = [
    ['seo', results.seo],
    ['geo', results.geo],
    ['compliance', results.compliance],
  ];
  for (const [type, result] of order) {
    const [row] = await db
      .insert(audits)
      .values({
        workspaceId: project.workspaceId,
        projectId: project.id,
        auditType: type,
        decision: result.decision,
        score: result.score !== null ? result.score.toFixed(2) : null,
        report: result as unknown as Record<string, unknown>,
        rulesetVersion: result.rulesetVersion,
        createdAt: new Date(),
      })
      .returning({ id: audits.id });
    ids[type] = row.id;
    for (const check of result.checks) {
      if (check.status === 'fail' && (check.severity === 'high' || check.severity === 'critical')) {
        allBlockers.push(`${type}:${check.id}`);
      }
    }
  }
  const anyWarnDecision = order.some(([, r]) => r.decision === 'needs_human_review');
  const anyBlock = order.some(([, r]) => r.decision === 'block') || allBlockers.length > 0;
  await db
    .update(pagesTable)
    .set({
      auditStatus: anyBlock ? 'blocked' : anyWarnDecision ? 'needs_human_review' : 'passed',
      qualityScore: results.seo.score !== null ? results.seo.score.toFixed(2) : null,
      updatedAt: new Date(),
    })
    .where(eq(pagesTable.projectId, project.id));

  return { ...results, ids, blockers: Array.from(new Set(allBlockers)) };
}

/**
 * Runs SEO, GEO and compliance audits against the built site and persists all
 * three audit rows. The HTTP probe uses a self-hosted static server on an
 * ephemeral port, while canonical URLs are compared against ctx.siteBaseUrl.
 */
export async function runAuditsForProject(
  ctx: WorkflowContext,
  project: Project,
): Promise<PersistedAudits> {
  const spec = getProjectSpec(project);
  if (!spec) throw new Error('Project has no SiteSpec');
  const config = resolveProjectConfig(project.config);
  const siteDir = path.join(ctx.repoRoot, 'sites', project.slug);
  const snapshot = await collectSiteSnapshot(siteDir, ctx.siteBaseUrl);
  await syncPagesFromSpec(ctx.db, project, spec, snapshot);

  const server = await startStaticServer(path.join(siteDir, 'dist'));
  let http;
  try {
    http = await probeSiteHttp(server.origin, [...spec.pages.map((p) => p.slug), '/sitemap.xml', '/robots.txt']);
  } finally {
    await server.close();
  }

  let keywordLocale: string | null = null;
  const brief = (project.brief ?? {}) as Record<string, unknown>;
  if (typeof brief.keyword_id === 'string') {
    const [kw] = await ctx.db.select().from(keywordsTable).where(eq(keywordsTable.id, brief.keyword_id)).limit(1);
    keywordLocale = kw?.locale ?? null;
  }
  const seo = runSeoAudit({ snapshot, spec, config, http, keywordLocale });
  const geo = runGeoAudit({ snapshot, spec, config });
  const compliance = await runComplianceAudit({ snapshot, spec, config });
  return persistAuditResults(ctx.db, project, { seo, geo, compliance });
}

export async function getLatestAuditRows(db: Database, projectId: string) {
  const out: Partial<Record<'seo' | 'geo' | 'compliance', typeof audits.$inferSelect>> = {};
  for (const type of ['seo', 'geo', 'compliance'] as const) {
    const [row] = await db
      .select()
      .from(audits)
      .where(and(eq(audits.projectId, projectId), eq(audits.auditType, type)))
      .orderBy(desc(audits.createdAt))
      .limit(1);
    if (row) out[type] = row;
  }
  return out;
}

export interface ReleaseGateEvaluation {
  gate: GateResult;
  latestAudits: Awaited<ReturnType<typeof getLatestAuditRows>>;
}

/** Deterministic release gate from persisted state (PRD Appendix B). */
export async function evaluateProjectReleaseGate(
  db: Database,
  projectId: string,
  opts: { humanApproval?: boolean } = {},
): Promise<ReleaseGateEvaluation> {
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project) throw new Error('Project not found');
  const latestAudits = await getLatestAuditRows(db, projectId);
  const brief = (project.brief ?? {}) as Record<string, unknown>;
  const briefCore = (brief.brief ?? {}) as Record<string, unknown>;
  const build = (brief.build ?? {}) as Record<string, unknown>;
  const e2e = (brief.e2e ?? {}) as Record<string, unknown>;

  const auditEntries = (['seo', 'geo', 'compliance'] as const)
    .map((type) => latestAudits[type])
    .filter(Boolean)
    .map((row) => {
      const report = row!.report as unknown as AuditResult;
      return {
        auditType: row!.auditType,
        decision: row!.decision,
        hasCriticalOrHighIssue: (report.checks ?? []).some(
          (c) => (c.status === 'fail' || c.status === 'warning') && (c.severity === 'high' || c.severity === 'critical'),
        ),
      };
    });

  const [previewDeployment] = await db
    .select()
    .from(deployments)
    .where(and(eq(deployments.projectId, projectId), eq(deployments.environment, 'preview')))
    .orderBy(desc(deployments.createdAt))
    .limit(1);

  const complianceReport = latestAudits.compliance?.report as unknown as AuditResult | undefined;
  const secretFindings = Number(complianceReport?.metrics?.secretFindings ?? 0);
  const valueProp = project.valueProposition ?? (typeof briefCore.value_proposition === 'string' ? briefCore.value_proposition : undefined);

  const gate = evaluateReleaseGate({
    project: {
      brief: { value_proposition: valueProp ?? '' },
      riskProfile: project.riskProfile,
      status: project.status,
    },
    build: { success: Boolean(build.success) },
    e2e: { allCriticalPassed: Boolean(e2e.passed) },
    audits: auditEntries,
    secretsScan: { findings: Number.isFinite(secretFindings) ? secretFindings : 0 },
    domain: { previewVerified: Boolean(previewDeployment && previewDeployment.status === 'ready' && previewDeployment.deploymentUrl) },
    humanApproval: opts.humanApproval ?? false,
  });

  return { gate, latestAudits };
}
