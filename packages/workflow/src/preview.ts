import path from 'node:path';
import { and, desc, eq } from 'drizzle-orm';
import { AuditResultSchema, resolveProjectConfig } from '@asf/contracts';
import { probeSiteHttp } from '@asf/audit';
import {
  audits,
  deployments,
  projects,
  transitionProject,
  type Job,
  type Project,
} from '@asf/db';
import { redactString } from '@asf/shared';
import { runCommand, tail } from './commands';
import type { WorkflowContext } from './context';
import { WorkflowError } from './errors';
import { getProjectSpec } from './audits';
import { startStaticServer } from './local-preview';

async function getHeadSha(ctx: WorkflowContext): Promise<string | null> {
  const res = await runCommand('git', ['rev-parse', 'HEAD'], { cwd: ctx.repoRoot });
  const sha = res.stdout.trim();
  return res.exitCode === 0 && /^[0-9a-f]{40}$/.test(sha) ? sha : null;
}

/**
 * Preview smoke stage: serve the built dist, probe core pages, then drive the
 * Playwright suite against that server. Passing it moves preview_ready →
 * release_ready. A failure blocks the project instead of marking it ready.
 */
export async function handlePreviewProject(
  ctx: WorkflowContext,
  job: Job,
): Promise<Record<string, unknown>> {
  if (!job.projectId) throw new WorkflowError('INVALID_STATE', 'preview_project requires project_id');
  const [project] = await ctx.db.select().from(projects).where(eq(projects.id, job.projectId)).limit(1);
  if (!project) throw new WorkflowError('NOT_FOUND', `Project not found: ${job.projectId}`, 404);
  if (!['preview_ready', 'release_ready'].includes(project.status)) {
    throw new WorkflowError('INVALID_STATE', `Project status ${project.status} is not preview_ready`, 409);
  }
  const spec = getProjectSpec(project);
  if (!spec) throw new WorkflowError('INVALID_STATE', 'Project has no SiteSpec', 409);
  const siteDir = path.join(ctx.repoRoot, 'sites', project.slug);
  const distDir = path.join(siteDir, 'dist');

  const server = await startStaticServer(distDir);
  let http: Awaited<ReturnType<typeof probeSiteHttp>> | null = null;
  let e2ePassed = false;
  let e2eOutput = '';
  try {
    http = await probeSiteHttp(server.origin, [
      ...spec.pages.map((p) => p.slug),
      '/sitemap.xml',
      '/robots.txt',
    ]);
    const pw = await runCommand('npx', ['--no-install', 'playwright', 'test', '--reporter=line'], {
      cwd: siteDir,
      env: { E2E_BASE_URL: server.origin, CI: '1' },
      timeoutMs: 300_000,
    });
    e2ePassed = pw.exitCode === 0;
    e2eOutput = tail(`${pw.stdout}\n${pw.stderr}`, 2500);
  } finally {
    await server.close();
  }

  const allPages200 = spec.pages.every((p) => http?.statuses[p.slug] === 200);
  const assets200 = http?.statuses['/sitemap.xml'] === 200 && http?.statuses['/robots.txt'] === 200;
  const notFoundOk = http?.notFoundStatus === 404 && http?.notFoundNoindex === true;
  const smokePassed = allPages200 && assets200 && notFoundOk && e2ePassed;

  const [fresh] = await ctx.db.select().from(projects).where(eq(projects.id, project.id)).limit(1);
  const current = fresh ?? project;
  const brief = { ...((current.brief ?? {}) as Record<string, unknown>) };
  brief.e2e = {
    passed: e2ePassed,
    smoke_passed: smokePassed,
    executed_at: new Date().toISOString(),
    detail: redactString(e2eOutput).slice(-1800),
    pages_200: allPages200,
    not_found_ok: notFoundOk,
  };

  const buildInfo = (brief.build ?? {}) as Record<string, unknown>;
  const contentHash = typeof buildInfo.content_hash === 'string' ? buildInfo.content_hash : 'local';
  const commitSha = (await getHeadSha(ctx)) ?? `local-${contentHash.slice(0, 40)}`;

  const [seoAudit] = await ctx.db
    .select()
    .from(audits)
    .where(and(eq(audits.projectId, project.id), eq(audits.auditType, 'seo')))
    .orderBy(desc(audits.createdAt))
    .limit(1);

  const [deployment] = await ctx.db
    .insert(deployments)
    .values({
      workspaceId: project.workspaceId,
      projectId: project.id,
      provider: 'local-static',
      environment: 'preview',
      status: smokePassed ? 'ready' : 'error',
      commitSha,
      deploymentUrl: smokePassed ? server.origin : null,
      initiatedBy: `worker:${ctx.workerId}`,
      auditId: seoAudit?.id ?? null,
      error: smokePassed
        ? null
        : {
            reason: 'PREVIEW_SMOKE_FAILED',
            pages200: allPages200,
            assets200,
            notFoundOk,
            e2ePassed,
            output: redactString(e2eOutput).slice(-1000),
          },
      completedAt: new Date(),
    })
    .returning();

  brief.preview_deployment_id = deployment.id;
  await ctx.db
    .update(projects)
    .set({ brief, updatedAt: new Date() })
    .where(eq(projects.id, project.id));

  if (!smokePassed) {
    const blockers = [
      ...(allPages200 ? [] : ['PREVIEW_PAGES_NOT_200']),
      ...(assets200 ? [] : ['PREVIEW_ASSETS_MISSING']),
      ...(notFoundOk ? [] : ['PREVIEW_404_INVALID']),
      ...(e2ePassed ? [] : ['E2E_FAILED']),
    ];
    await transitionProject({
      db: ctx.db,
      projectId: project.id,
      to: 'blocked',
      actorType: 'worker',
      actorId: ctx.workerId,
      jobId: job.id,
      blockers,
      message: 'Preview 冒烟/E2E 未通过',
      metadata: { deployment_id: deployment.id, e2e: e2ePassed, pages_200: allPages200 },
    });
    return { status: 'blocked', blockers, e2ePassed, smokePassed };
  }

  if (project.status === 'preview_ready') {
    await transitionProject({
      db: ctx.db,
      projectId: project.id,
      to: 'release_ready',
      actorType: 'worker',
      actorId: ctx.workerId,
      jobId: job.id,
      message: 'Preview 冒烟与 Playwright E2E 通过，进入 release_ready',
      metadata: { deployment_id: deployment.id, e2e: true },
    });
  }

  return { status: 'release_ready', deploymentId: deployment.id, e2ePassed, smokePassed };
}

/** Manual re-audit job: auditing → audits → blocked | preview_ready. */
export async function handleAuditProject(
  ctx: WorkflowContext,
  job: Job,
): Promise<Record<string, unknown>> {
  if (!job.projectId) throw new WorkflowError('INVALID_STATE', 'audit_project requires project_id');
  const [project] = await ctx.db.select().from(projects).where(eq(projects.id, job.projectId)).limit(1);
  if (!project) throw new WorkflowError('NOT_FOUND', 'Project not found', 404);
  if (!['preview_ready', 'release_ready', 'blocked', 'auditing'].includes(project.status)) {
    throw new WorkflowError('INVALID_STATE', `Project status ${project.status} cannot be audited`, 409);
  }
  if (project.status !== 'auditing') {
    await transitionProject({
      db: ctx.db,
      projectId: project.id,
      to: 'auditing',
      actorType: 'worker',
      actorId: ctx.workerId,
      jobId: job.id,
      message: '重新运行 SEO/GEO/合规审计',
    });
  }
  const { runAuditsForProject } = await import('./audits');
  const [fresh] = await ctx.db.select().from(projects).where(eq(projects.id, project.id)).limit(1);
  const result = await runAuditsForProject(ctx, fresh ?? project);
  if (result.blockers.length > 0) {
    await transitionProject({
      db: ctx.db,
      projectId: project.id,
      to: 'blocked',
      actorType: 'worker',
      actorId: ctx.workerId,
      jobId: job.id,
      blockers: result.blockers,
      message: `复审仍被阻断: ${result.blockers.join(', ')}`,
    });
    return { status: 'blocked', blockers: result.blockers, auditIds: result.ids };
  }
  await transitionProject({
    db: ctx.db,
    projectId: project.id,
    to: 'preview_ready',
    actorType: 'worker',
    actorId: ctx.workerId,
    jobId: job.id,
    message: '复审通过',
    metadata: { audit_ids: result.ids },
  });
  const { enqueueJob } = await import('@asf/db');
  await enqueueJob(ctx.db, {
    workspaceId: project.workspaceId,
    projectId: project.id,
    type: 'preview_project',
    payload: { create_preview: true },
    priority: 80,
    idempotencyKey: `preview:audit:${job.id}`,
  });
  return { status: 'preview_ready', auditIds: result.ids };
}

/** Parse an audit report stored in JSONB back into the typed shape. */
export function parseAuditReport(report: unknown) {
  return AuditResultSchema.safeParse(report);
}

export { resolveProjectConfig, type Project };
