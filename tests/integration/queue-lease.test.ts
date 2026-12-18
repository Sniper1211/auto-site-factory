import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import {
  cancelJob,
  claimJob,
  completeJob,
  enqueueJob,
  failJob,
  getJobById,
  getOrCreateDefaultWorkspace,
  heartbeatJob,
  jobs,
  projects,
  reapExpiredJobs,
  retryJob,
} from '@asf/db';
import { computeBackoffSeconds } from '@asf/db';
import { makeTestDb, type TestDb } from '../helpers/test-db';

let t: TestDb;
let workspaceId: string;
let projectId: string;

beforeEach(async () => {
  t = await makeTestDb();
  const ws = await getOrCreateDefaultWorkspace(t.db);
  workspaceId = ws.id;
  const [project] = await t.db
    .insert(projects)
    .values({ workspaceId, name: 'Queue Test', slug: 'queue-test', siteType: 'calculator' })
    .returning();
  projectId = project.id;
});

afterEach(async () => {
  await t.close();
});

describe('PostgreSQL job queue (lease + heartbeat)', () => {
  it('enqueues with idempotency key exactly once', async () => {
    const a = await enqueueJob(t.db, {
      workspaceId,
      projectId,
      type: 'build_project',
      payload: { build_version: 'mvp-1' },
      idempotencyKey: 'same-key-123',
    });
    const b = await enqueueJob(t.db, {
      workspaceId,
      projectId,
      type: 'build_project',
      payload: { build_version: 'different-body' },
      idempotencyKey: 'same-key-123',
    });
    expect(a.id).toBe(b.id);
    const rows = await t.db.select().from(jobs);
    expect(rows).toHaveLength(1);
  });

  it('enforces one active build job per project through the partial unique index', async () => {
    const a = await enqueueJob(t.db, { workspaceId, projectId, type: 'build_project', payload: {} });
    const b = await enqueueJob(t.db, { workspaceId, projectId, type: 'build_project', payload: {} });
    expect(b.id).toBe(a.id);
    await t.db.delete(jobs).where(eq(jobs.id, a.id));
    const c = await enqueueJob(t.db, { workspaceId, projectId, type: 'build_project', payload: {} });
    expect(c.id).not.toBe(a.id);
  });

  it('claims atomically, sets lease, and a second worker gets nothing', async () => {
    await enqueueJob(t.db, { workspaceId, projectId, type: 'build_project', payload: {} });
    const claimed = await claimJob(t.db, 'worker-a');
    expect(claimed).not.toBeNull();
    expect(claimed!.status).toBe('running');
    expect(claimed!.attempts).toBe(1);
    expect(claimed!.lockedBy).toBe('worker-a');
    expect(claimed!.lockedUntil).not.toBeNull();
    const second = await claimJob(t.db, 'worker-b');
    expect(second).toBeNull();
  });

  it('heartbeat extends the lease only for the owning worker', async () => {
    await enqueueJob(t.db, { workspaceId, projectId, type: 'build_project', payload: {} });
    const claimed = await claimJob(t.db, 'worker-a', { leaseSeconds: 30 });
    expect(await heartbeatJob(t.db, claimed!.id, 'worker-b')).toBe(false);
    expect(await heartbeatJob(t.db, claimed!.id, 'worker-a', 300)).toBe(true);
    const after = await getJobById(t.db, claimed!.id);
    expect(after!.lockedUntil!.getTime()).toBeGreaterThan(claimed!.lockedUntil!.getTime());
  });

  it('reclaims an expired lease after a worker crash, with attempts incremented', async () => {
    await enqueueJob(t.db, { workspaceId, projectId, type: 'build_project', payload: {}, maxAttempts: 3 });
    const first = await claimJob(t.db, 'crashed-worker');
    await t.db.execute(sql`update jobs set locked_until = now() - interval '2 minutes' where id = ${first!.id}`);
    // A new worker cannot claim while status is still running.
    expect(await claimJob(t.db, 'worker-b')).toBeNull();
    const reaped = await reapExpiredJobs(t.db);
    expect(reaped).toContain(first!.id);
    const afterReap = await getJobById(t.db, first!.id);
    expect(afterReap!.status).toBe('retry_wait');
    const second = await claimJob(t.db, 'worker-b');
    expect(second!.id).toBe(first!.id);
    expect(second!.attempts).toBe(2);
  });

  it('fails after max attempts when leases keep expiring', async () => {
    await enqueueJob(t.db, { workspaceId, projectId, type: 'build_project', payload: {}, maxAttempts: 2 });
    await claimJob(t.db, 'w1');
    await t.db.execute(sql`update jobs set locked_until = now() - interval '1 minute' where status = 'running'`);
    await reapExpiredJobs(t.db);
    await claimJob(t.db, 'w2'); // attempts = 2
    await t.db.execute(sql`update jobs set locked_until = now() - interval '1 minute' where status = 'running'`);
    await reapExpiredJobs(t.db);
    const [row] = await t.db.select().from(jobs);
    expect(row.status).toBe('failed');
    expect(row.errorCode).toBe('LEASE_EXPIRED');
  });

  it('completes and fails with retry backoff; respects retryAfterSeconds', async () => {
    const job = await enqueueJob(t.db, { workspaceId, projectId, type: 'build_project', payload: {} });
    await claimJob(t.db, 'w1');
    const before = Date.now();
    const retry = await failJob(t.db, job.id, 'w1', {
      errorCode: 'TEMPORARY',
      errorMessage: 'rate limited',
      retryAfterSeconds: 120,
    });
    expect(retry!.status).toBe('retry_wait');
    expect(retry!.runAfter.getTime()).toBeGreaterThanOrEqual(before + 119_000);
    // advance the retry time so the next claim is allowed in this test
    await t.db.execute(sql`update jobs set run_after = now() where id = ${job.id}`);
    const claimedAgain = await claimJob(t.db, 'w2');
    expect(claimedAgain).not.toBeNull();
    expect(await completeJob(t.db, job.id, 'w2', { ok: true })).toBe(true);
    const done = await getJobById(t.db, job.id);
    expect(done!.status).toBe('succeeded');
    expect(done!.result).toEqual({ ok: true });
    expect(await completeJob(t.db, job.id, 'w2', {})).toBe(false);
  });

  it('does not retry non-retryable failures', async () => {
    const job = await enqueueJob(t.db, { workspaceId, projectId, type: 'build_project', payload: {} });
    await claimJob(t.db, 'w1');
    const failed = await failJob(t.db, job.id, 'w1', {
      errorCode: 'VALIDATION_ERROR',
      errorMessage: 'bad payload',
      retryable: false,
    });
    expect(failed!.status).toBe('failed');
    expect(failed!.errorCode).toBe('VALIDATION_ERROR');
  });

  it('cancels queued jobs, retries failed jobs, and rejects wrong states', async () => {
    const job = await enqueueJob(t.db, { workspaceId, projectId, type: 'build_project', payload: {} });
    const cancelled = await cancelJob(t.db, job.id);
    expect(cancelled!.status).toBe('cancelled');
    expect(await cancelJob(t.db, job.id)).toBeNull();
    const failedJob = await enqueueJob(t.db, { workspaceId, projectId, type: 'health_check', payload: {} });
    await claimJob(t.db, 'w1');
    await failJob(t.db, failedJob.id, 'w1', { errorCode: 'X', errorMessage: 'x', retryable: false });
    const retried = await retryJob(t.db, failedJob.id);
    expect(retried!.status).toBe('queued');
    expect(retried!.attempts).toBe(0);
  });
});

describe('backoff policy', () => {
  it('is exponential with a cap and honours Retry-After', () => {
    expect(computeBackoffSeconds(1, 45)).toBe(45);
    expect(computeBackoffSeconds(1, 99999)).toBe(3600);
    const a = computeBackoffSeconds(1);
    const b = computeBackoffSeconds(2);
    const c = computeBackoffSeconds(5);
    expect(a).toBeGreaterThanOrEqual(15);
    expect(a).toBeLessThan(20);
    expect(b).toBeGreaterThanOrEqual(30);
    expect(c).toBeLessThanOrEqual(305);
  });
});
