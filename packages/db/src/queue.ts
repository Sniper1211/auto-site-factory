import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import type { JobType } from '@asf/contracts';
import type { Database } from './client';
import { jobs, type Job } from './schema';

export interface EnqueueJobInput {
  workspaceId: string;
  projectId?: string | null;
  type: JobType;
  payload?: Record<string, unknown>;
  priority?: number;
  runAfter?: Date;
  maxAttempts?: number;
  idempotencyKey?: string;
}

export interface LeaseOptions {
  leaseSeconds?: number;
  types?: JobType[];
}

function asDate(value: unknown): Date | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Convert a raw SQL row (snake_case) into the Drizzle Job shape. */
export function jobFromRaw(row: Record<string, unknown>): Job {
  return {
    id: String(row.id),
    workspaceId: String(row.workspace_id),
    projectId: (row.project_id as string | null) ?? null,
    type: String(row.type),
    status: row.status as Job['status'],
    priority: Number(row.priority ?? 100),
    payload: (row.payload as Record<string, unknown>) ?? {},
    result: (row.result as Record<string, unknown> | null) ?? null,
    attempts: Number(row.attempts ?? 0),
    maxAttempts: Number(row.max_attempts ?? 3),
    runAfter: asDate(row.run_after) ?? new Date(),
    lockedBy: (row.locked_by as string | null) ?? null,
    lockedUntil: asDate(row.locked_until),
    heartbeatAt: asDate(row.heartbeat_at),
    errorCode: (row.error_code as string | null) ?? null,
    errorMessage: (row.error_message as string | null) ?? null,
    idempotencyKey: (row.idempotency_key as string | null) ?? null,
    createdAt: asDate(row.created_at) ?? new Date(),
    startedAt: asDate(row.started_at),
    finishedAt: asDate(row.finished_at),
  };
}

export async function getJobById(db: Database, jobId: string): Promise<Job | undefined> {
  const rows = await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1);
  return rows[0];
}

/**
 * Insert a job. Idempotency key and the per-project "one active job per type"
 * partial unique index are both handled with ON CONFLICT DO NOTHING, after which
 * the existing row is returned instead of creating a duplicate.
 */
export async function enqueueJob(db: Database, input: EnqueueJobInput): Promise<Job> {
  const inserted = await db.execute(sql`
    insert into jobs (workspace_id, project_id, type, priority, payload, run_after, max_attempts, idempotency_key)
    values (
      ${input.workspaceId}::uuid,
      ${input.projectId ?? null}::uuid,
      ${input.type},
      ${input.priority ?? 100},
      ${JSON.stringify(input.payload ?? {})}::jsonb,
      ${(input.runAfter ?? new Date()).toISOString()}::timestamptz,
      ${input.maxAttempts ?? 3},
      ${input.idempotencyKey ?? null}
    )
    on conflict do nothing
    returning id
  `);

  if (inserted.rows.length > 0) {
    const id = String((inserted.rows[0] as Record<string, unknown>).id);
    const job = await getJobById(db, id);
    if (job) return job;
  }

  if (input.idempotencyKey) {
    const existing = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.workspaceId, input.workspaceId), eq(jobs.idempotencyKey, input.idempotencyKey)))
      .limit(1);
    if (existing[0]) return existing[0];
  }

  if (input.projectId) {
    const active = await db
      .select()
      .from(jobs)
      .where(
        and(
          eq(jobs.projectId, input.projectId),
          eq(jobs.type, input.type),
          sql`${jobs.status} in ('queued','retry_wait','running')`,
        ),
      )
      .orderBy(desc(jobs.createdAt))
      .limit(1);
    if (active[0]) return active[0];
  }

  throw new Error(`enqueueJob: insert was ignored but no existing ${input.type} job was found`);
}

/**
 * Atomically claim one due job with FOR UPDATE SKIP LOCKED. Increments attempts
 * and sets a 90s (default) lease. Reclaiming requires the lease to have expired
 * via reapExpiredJobs first, as in the PRD's SQL baseline.
 */
export async function claimJob(db: Database, workerId: string, opts: LeaseOptions = {}): Promise<Job | null> {
  const leaseSeconds = opts.leaseSeconds ?? 90;
  const types = opts.types;
  const typeFilter = types?.length
    ? sql`and type in (${sql.join(types.map((t) => sql`${t}`), sql`, `)})`
    : sql``;

  const result = await db.execute(sql`
    with candidate as (
      select id from jobs
      where status in ('queued','retry_wait')
        and run_after <= now()
        and (locked_until is null or locked_until < now())
        ${typeFilter}
      order by priority desc, created_at asc
      for update skip locked
      limit 1
    )
    update jobs j
    set status = 'running',
        locked_by = ${workerId},
        locked_until = now() + make_interval(secs => ${leaseSeconds}),
        heartbeat_at = now(),
        started_at = coalesce(started_at, now()),
        attempts = attempts + 1
    from candidate
    where j.id = candidate.id
    returning j.*
  `);
  if (!result.rows.length) return null;
  return jobFromRaw(result.rows[0] as Record<string, unknown>);
}

export async function heartbeatJob(
  db: Database,
  jobId: string,
  workerId: string,
  leaseSeconds = 90,
): Promise<boolean> {
  const result = await db.execute(sql`
    update jobs
    set locked_until = now() + make_interval(secs => ${leaseSeconds}),
        heartbeat_at = now()
    where id = ${jobId}::uuid and locked_by = ${workerId} and status = 'running'
    returning id
  `);
  return result.rows.length > 0;
}

export async function completeJob(
  db: Database,
  jobId: string,
  workerId: string,
  result: Record<string, unknown>,
): Promise<boolean> {
  const res = await db.execute(sql`
    update jobs
    set status = 'succeeded',
        result = ${JSON.stringify(result)}::jsonb,
        finished_at = now(),
        locked_by = null,
        locked_until = null,
        error_code = null,
        error_message = null
    where id = ${jobId}::uuid and locked_by = ${workerId} and status = 'running'
    returning id
  `);
  return res.rows.length > 0;
}

export function computeBackoffSeconds(attempts: number, retryAfterSeconds?: number): number {
  if (retryAfterSeconds !== undefined) return Math.max(1, Math.min(retryAfterSeconds, 3600));
  const base = Math.min(300, 15 * Math.pow(2, Math.max(0, attempts - 1)));
  const jitter = Math.floor(Math.random() * 5);
  return base + jitter;
}

export async function failJob(
  db: Database,
  jobId: string,
  workerId: string,
  opts: { errorCode: string; errorMessage: string; retryAfterSeconds?: number; retryable?: boolean },
): Promise<Job | null> {
  const [current] = await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1);
  if (!current) return null;
  if (current.lockedBy !== workerId || current.status !== 'running') return null;

  const retryable = opts.retryable ?? true;
  const shouldRetry = retryable && current.attempts < current.maxAttempts;
  const delaySeconds = shouldRetry ? computeBackoffSeconds(current.attempts, opts.retryAfterSeconds) : 0;
  const nextRun = new Date(Date.now() + delaySeconds * 1000);
  const message = opts.errorMessage.slice(0, 2000);
  const updated = await db.execute(sql`
    update jobs
    set status = ${shouldRetry ? 'retry_wait' : 'failed'}::job_status,
        run_after = ${nextRun.toISOString()}::timestamptz,
        error_code = ${opts.errorCode},
        error_message = ${message},
        finished_at = ${shouldRetry ? null : new Date().toISOString()}::timestamptz,
        locked_by = null,
        locked_until = null
    where id = ${jobId}::uuid and locked_by = ${workerId}
    returning *
  `);
  if (!updated.rows.length) return null;
  return jobFromRaw(updated.rows[0] as Record<string, unknown>);
}

/** Return expired running jobs to the queue (or fail them when attempts exhausted). */
export async function reapExpiredJobs(db: Database): Promise<string[]> {
  const res = await db.execute(sql`
    update jobs
    set status = case when attempts >= max_attempts then 'failed'::job_status else 'retry_wait'::job_status end,
        run_after = case when attempts >= max_attempts then run_after else now() end,
        error_code = coalesce(error_code, 'LEASE_EXPIRED'),
        error_message = coalesce(error_message, 'Worker lease expired before completion'),
        finished_at = case when attempts >= max_attempts then now() else null end,
        locked_by = null,
        locked_until = null
    where status = 'running' and locked_until is not null and locked_until < now()
    returning id
  `);
  return res.rows.map((r) => String((r as Record<string, unknown>).id));
}

export async function cancelJob(db: Database, jobId: string): Promise<Job | null> {
  const res = await db.execute(sql`
    update jobs
    set status = 'cancelled', finished_at = now(), locked_by = null, locked_until = null
    where id = ${jobId}::uuid and status in ('queued','retry_wait')
    returning *
  `);
  if (!res.rows.length) return null;
  return jobFromRaw(res.rows[0] as Record<string, unknown>);
}

export async function retryJob(db: Database, jobId: string): Promise<Job | null> {
  const res = await db.execute(sql`
    update jobs
    set status = 'queued', attempts = 0, run_after = now(), error_code = null, error_message = null,
        finished_at = null, locked_by = null, locked_until = null
    where id = ${jobId}::uuid and status = 'failed'
    returning *
  `);
  if (!res.rows.length) return null;
  return jobFromRaw(res.rows[0] as Record<string, unknown>);
}

export async function listJobs(
  db: Database,
  opts: { workspaceId: string; projectId?: string; status?: string; limit?: number },
): Promise<Job[]> {
  const filters = [eq(jobs.workspaceId, opts.workspaceId)];
  if (opts.projectId) filters.push(eq(jobs.projectId, opts.projectId));
  if (opts.status) filters.push(sql`${jobs.status} = ${opts.status}` as never);
  const rows = await db
    .select()
    .from(jobs)
    .where(and(...filters))
    .orderBy(desc(jobs.createdAt))
    .limit(Math.min(opts.limit ?? 50, 100));
  return rows;
}

/** Find the first queued/running job for a project of one of the given types. */
export async function findActiveJob(db: Database, projectId: string, types: JobType[]): Promise<Job | undefined> {
  const rows = await db
    .select()
    .from(jobs)
    .where(
      and(
        eq(jobs.projectId, projectId),
        sql`${jobs.status} in ('queued','retry_wait','running')`,
        sql`${jobs.type} in (${sql.join(types.map((t) => sql`${t}`), sql`, `)})`,
      ),
    )
    .orderBy(desc(jobs.createdAt))
    .limit(1);
  return rows[0];
}

export async function hasActiveJob(db: Database, projectId: string): Promise<boolean> {
  const rows = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        eq(jobs.projectId, projectId),
        sql`${jobs.status} in ('queued','retry_wait','running')`,
        or(isNull(jobs.projectId), sql`true`),
      ),
    )
    .limit(1);
  return rows.length > 0;
}
