import { eq } from 'drizzle-orm';
import { BuildProjectPayloadSchema, resolveProjectConfig } from '@asf/contracts';
import { generatePercentageCalculatorSite } from '@asf/site-kits';
import { enqueueJob, projects, transitionProject, type Job, type Project } from '@asf/db';
import { redactString } from '@asf/shared';
import { runCommand, tail } from './commands';
import type { WorkflowContext } from './context';
import { WorkflowError } from './errors';
import { getProjectSpec, runAuditsForProject } from './audits';

async function markBlocked(
  ctx: WorkflowContext,
  project: Project,
  job: Job,
  blockers: string[],
  message: string,
): Promise<void> {
  await transitionProject({
    db: ctx.db,
    projectId: project.id,
    to: 'blocked',
    actorType: 'worker',
    actorId: ctx.workerId,
    jobId: job.id,
    blockers,
    message,
  });
}

/**
 * Job handler: generate the controlled Astro site from SiteSpec, run unit tests
 * and astro build, then run all three audits. Emits preview_ready (and queues a
 * preview smoke job) only when every gate check is green; otherwise blocked.
 */
export async function handleBuildProject(
  ctx: WorkflowContext,
  job: Job,
): Promise<Record<string, unknown>> {
  if (!job.projectId) throw new WorkflowError('INVALID_STATE', 'build_project requires project_id');
  const parsedPayload = BuildProjectPayloadSchema.safeParse(job.payload);
  if (!parsedPayload.success) throw new WorkflowError('VALIDATION_ERROR', 'Invalid build payload');
  const payload = parsedPayload.data;

  const [project] = await ctx.db.select().from(projects).where(eq(projects.id, job.projectId)).limit(1);
  if (!project) throw new WorkflowError('NOT_FOUND', `Project not found: ${job.projectId}`, 404);
  if (project.status === 'paused') {
    throw new WorkflowError('PAUSED', 'Project is paused; build jobs are not allowed', 409);
  }
  if (!['spec_ready', 'blocked', 'failed', 'preview_ready', 'auditing', 'generating'].includes(project.status)) {
    throw new WorkflowError('INVALID_STATE', `Project status ${project.status} cannot be built`, 409);
  }
  const spec = getProjectSpec(project);
  if (!spec) throw new WorkflowError('INVALID_STATE', 'Project has no SiteSpec; run architect first', 409);

  if (project.status !== 'generating') {
    await transitionProject({
      db: ctx.db,
      projectId: project.id,
      to: 'generating',
      actorType: 'worker',
      actorId: ctx.workerId,
      jobId: job.id,
      message: `开始构建 ${payload.build_version}`,
    });
  }

  const config = resolveProjectConfig(project.config);
  let generated;
  try {
    generated = await generatePercentageCalculatorSite({
      spec,
      config,
      repoRoot: ctx.repoRoot,
      baseUrl: ctx.siteBaseUrl,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const updated = await ctx.db
      .update(projects)
      .set({
        brief: {
          ...(project.brief as Record<string, unknown>),
          build: { success: false, error: redactString(message), build_version: payload.build_version, finished_at: new Date().toISOString() },
        },
        updatedAt: new Date(),
      })
      .where(eq(projects.id, project.id))
      .returning();
    await markBlocked(ctx, updated[0] ?? project, job, ['GENERATION_FAILED'], `站点生成失败: ${redactString(message).slice(0, 300)}`);
    return { status: 'blocked', blockers: ['GENERATION_FAILED'] };
  }

  const siteDir = generated.siteDir;
  const testResult = await runCommand('npm', ['run', 'test', '--silent'], {
    cwd: siteDir,
    timeoutMs: 120_000,
  });
  const buildResult = await runCommand('npm', ['run', 'build', '--silent'], {
    cwd: siteDir,
    env: { SITE_URL: ctx.siteBaseUrl },
    timeoutMs: 180_000,
  });
  const testsOk = testResult.exitCode === 0;
  const buildOk = buildResult.exitCode === 0;

  const [fresh] = await ctx.db.select().from(projects).where(eq(projects.id, project.id)).limit(1);
  const currentBrief = { ...((fresh ?? project).brief as Record<string, unknown>) };
  currentBrief.build = {
    success: testsOk && buildOk,
    tests: { success: testsOk, exit_code: testResult.exitCode, duration_ms: testResult.durationMs, output: tail(testResult.stdout + testResult.stderr, 1500) },
    build: { success: buildOk, exit_code: buildResult.exitCode, duration_ms: buildResult.durationMs, output: tail(buildResult.stdout + buildResult.stderr, 1500) },
    content_hash: generated.contentHash,
    build_version: payload.build_version,
    finished_at: new Date().toISOString(),
  };
  currentBrief.site_url = ctx.siteBaseUrl;

  await ctx.db
    .update(projects)
    .set({ brief: currentBrief, repoPath: `sites/${project.slug}`, updatedAt: new Date() })
    .where(eq(projects.id, project.id));

  if (!testsOk || !buildOk) {
    const blockers = [...(testsOk ? [] : ['UNIT_TESTS_FAILED']), ...(buildOk ? [] : ['BUILD_FAILED'])];
    const [p] = await ctx.db.select().from(projects).where(eq(projects.id, project.id)).limit(1);
    await markBlocked(ctx, p ?? project, job, blockers, '构建或单元测试未通过');
    return { status: 'blocked', blockers, testsOk, buildOk };
  }

  await transitionProject({
    db: ctx.db,
    projectId: project.id,
    to: 'auditing',
    actorType: 'worker',
    actorId: ctx.workerId,
    jobId: job.id,
    message: '构建与单元测试通过，开始 SEO/GEO/合规审计',
  });

  const [auditingProject] = await ctx.db.select().from(projects).where(eq(projects.id, project.id)).limit(1);
  const auditResult = await runAuditsForProject(ctx, auditingProject ?? project);

  if (auditResult.blockers.length > 0) {
    const [p] = await ctx.db.select().from(projects).where(eq(projects.id, project.id)).limit(1);
    await markBlocked(ctx, p ?? project, job, auditResult.blockers, `审计阻断：${auditResult.blockers.join(', ')}`);
    return { status: 'blocked', blockers: auditResult.blockers, auditIds: auditResult.ids };
  }

  await transitionProject({
    db: ctx.db,
    projectId: project.id,
    to: 'preview_ready',
    actorType: 'worker',
    actorId: ctx.workerId,
    jobId: job.id,
    message: '三项审计通过，进入 Preview 就绪',
    metadata: {
      audit_ids: auditResult.ids,
      seo_score: auditResult.seo.score,
      geo_score: auditResult.geo.score,
      compliance_decision: auditResult.compliance.decision,
    },
  });

  if (payload.create_preview) {
    await enqueueJob(ctx.db, {
      workspaceId: project.workspaceId,
      projectId: project.id,
      type: 'preview_project',
      payload: { create_preview: true },
      priority: 80,
      idempotencyKey: `preview:${project.id}:${job.id}`,
    });
  }

  return {
    status: 'preview_ready',
    auditIds: auditResult.ids,
    contentHash: generated.contentHash,
    files: generated.files.length,
  };
}
