import { AgentRunError } from '@asf/agents';
import type { JobType } from '@asf/contracts';
import {
  claimJob,
  completeJob,
  failJob,
  heartbeatJob,
  projects,
  reapExpiredJobs,
  type Job,
} from '@asf/db';
import { redactString, sleep } from '@asf/shared';
import { eq } from 'drizzle-orm';
import { handleArchitectProject } from './architect';
import { handleBuildProject } from './build';
import type { WorkflowContext } from './context';
import { WorkflowError } from './errors';
import { handleDiscoverKeywords } from './keywords';
import { handleScoreOpportunity } from './scoring';
import { handleAuditProject, handlePreviewProject } from './preview';
import { handleReleaseProject } from './release';
import { handleRollbackProject } from './rollback';

async function handleHealthCheck(ctx: WorkflowContext, job: Job): Promise<Record<string, unknown>> {
  let url = typeof job.payload.url === 'string' ? job.payload.url : undefined;
  if (!url && job.projectId) {
    const [project] = await ctx.db.select().from(projects).where(eq(projects.id, job.projectId)).limit(1);
    url = project?.productionUrl ?? undefined;
  }
  if (!url) throw new WorkflowError('INVALID_STATE', 'health_check needs a URL or a project with production_url', 400);
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  await res.text();
  return { url, status: res.status, ok: res.ok };
}

export async function handleJob(ctx: WorkflowContext, job: Job): Promise<Record<string, unknown>> {
  switch (job.type) {
    case 'discover_keywords':
      return handleDiscoverKeywords(ctx, job);
    case 'score_opportunity':
      return handleScoreOpportunity(ctx, job);
    case 'architect_project':
      return handleArchitectProject(ctx, job);
    case 'build_project':
      return handleBuildProject(ctx, job);
    case 'audit_project':
      return handleAuditProject(ctx, job);
    case 'preview_project':
      return handlePreviewProject(ctx, job);
    case 'release_project':
      return handleReleaseProject(ctx, job);
    case 'rollback_project':
      return handleRollbackProject(ctx, job);
    case 'health_check':
      return handleHealthCheck(ctx, job);
    default:
      throw new WorkflowError('UNKNOWN_JOB_TYPE', `Unknown job type: ${job.type}`, 400);
  }
}

export interface WorkerRunResult {
  jobId: string;
  type: string;
  status: 'succeeded' | 'failed' | 'retry_wait';
  error?: string;
  result?: Record<string, unknown>;
}

/**
 * One poll iteration: reap expired leases, atomically claim one due job, run
 * its handler while heartbeating every 20s, then complete or fail it.
 */
export async function runWorkerOnce(
  ctx: WorkflowContext,
  opts: { types?: JobType[]; leaseSeconds?: number } = {},
): Promise<WorkerRunResult | null> {
  const reaped = await reapExpiredJobs(ctx.db);
  if (reaped.length > 0) ctx.log.warn('worker.reaped_expired_jobs', { count: reaped.length, ids: reaped.slice(0, 5) });

  const job = await claimJob(ctx.db, ctx.workerId, {
    leaseSeconds: opts.leaseSeconds ?? 90,
    types: opts.types,
  });
  if (!job) return null;

  const started = Date.now();
  const log = ctx.log.child({ jobId: job.id, jobType: job.type, projectId: job.projectId });
  log.info('job.claimed', { attempt: job.attempts, maxAttempts: job.maxAttempts });

  const timer = setInterval(() => {
    void heartbeatJob(ctx.db, job.id, ctx.workerId, 90).catch((error: unknown) => {
      log.error('worker.heartbeat_failed', { error: redactString(error instanceof Error ? error.message : String(error)) });
    });
  }, 20_000);

  try {
    const result = await handleJob(ctx, job);
    await completeJob(ctx.db, job.id, ctx.workerId, result ?? {});
    log.info('job.succeeded', { durationMs: Date.now() - started });
    return { jobId: job.id, type: job.type, status: 'succeeded', result };
  } catch (error) {
    let retryable = true;
    let errorCode = 'JOB_ERROR';
    if (error instanceof WorkflowError) {
      retryable = error.status >= 500;
      errorCode = error.code;
    } else if (error instanceof AgentRunError) {
      retryable = false;
      errorCode = error.code;
    }
    const message = error instanceof Error ? error.message : String(error);
    const failed = await failJob(ctx.db, job.id, ctx.workerId, {
      errorCode,
      errorMessage: redactString(message),
      retryable,
    });
    log.error('job.failed', {
      error: redactString(message).slice(0, 500),
      retryable,
      nextStatus: failed?.status,
    });
    return {
      jobId: job.id,
      type: job.type,
      status: failed?.status === 'retry_wait' ? 'retry_wait' : 'failed',
      error: redactString(message).slice(0, 500),
    };
  } finally {
    clearInterval(timer);
  }
}

/** Run until the queue is empty (or maxIterations is reached). */
export async function drainWorker(
  ctx: WorkflowContext,
  opts: { maxIterations?: number; types?: JobType[] } = {},
): Promise<WorkerRunResult[]> {
  const results: WorkerRunResult[] = [];
  for (let i = 0; i < (opts.maxIterations ?? 200); i += 1) {
    const result = await runWorkerOnce(ctx, { types: opts.types });
    if (!result) break;
    results.push(result);
  }
  return results;
}

export async function runWorkerLoop(
  ctx: WorkflowContext,
  opts: { intervalMs?: number; types?: JobType[] } = {},
): Promise<never> {
  ctx.log.info('worker.started', { workerId: ctx.workerId, llm: ctx.llm.name, model: ctx.llm.defaultModel });
  for (;;) {
    const result = await runWorkerOnce(ctx, { types: opts.types });
    if (!result) await sleep(opts.intervalMs ?? 3000);
  }
}
