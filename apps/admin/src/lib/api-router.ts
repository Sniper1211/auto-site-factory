import { createHash, randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  AuditRequestSchema,
  BuildRequestSchema,
  ConvertRequestSchema,
  DiscoverRequestSchema,
  FrameworkSchema,
  ImportRequestSchema,
  MetricsImportRequestSchema,
  PauseRequestSchema,
  ProjectStatusSchema,
  ReleaseRequestSchema,
  RollbackRequestSchema,
  SiteTypeSchema,
  zodIssues,
  type ProjectStatus,
} from '@asf/contracts';
import {
  apiIdempotency,
  audits,
  canTransition,
  cancelJob,
  deployments,
  enqueueJob,
  findActiveJob,
  getJobById,
  getOrCreateDefaultWorkspace,
  jobs,
  keywords as keywordsTable,
  metrics as metricsTable,
  opportunities,
  pages as pagesTable,
  projectEvents,
  projects,
  retryJob,
  transitionProject,
  agentRuns,
  type Database,
  type Job,
  type Project,
} from '@asf/db';
import { parseKeywordCsv } from '@asf/providers';
import {
  convertOpportunityToProject,
  createDraftProject,
  evaluateProjectReleaseGate,
  getKeywordByOpportunityOrKeywordId,
  importKeywords,
  getProjectSpec,
  importMetrics,
  parseMetricsCsv,
  computeProjectOutcome,
  computeFreshness,
  WorkflowError,
} from '@asf/workflow';
import { authenticateRequest, SESSION_COOKIE, SESSION_MAX_AGE, signSession, verifyCredentials, type AdminIdentity } from './auth';
import { getAdminDb } from './db';

class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;
  constructor(code: string, message: string, status = 400, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

interface ApiContext {
  req: NextRequest;
  method: string;
  segments: string[];
  body: unknown;
  bodyText: string;
  admin: AdminIdentity;
  workspaceId: string;
  requestId: string;
  db: Database;
}

interface ApiResult {
  status?: number;
  body: unknown;
}

function apiErrorResponse(status: number, code: string, message: string, requestId: string, details?: unknown): Response {
  return NextResponse.json(
    { error: { code, message, ...(details !== undefined ? { details } : {}), request_id: requestId } },
    { status },
  );
}

function parseInput<T>(schema: z.ZodType<T>, data: unknown, message = '请求参数校验失败'): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new ApiError('VALIDATION_ERROR', message, 400, zodIssues(parsed.error));
  return parsed.data;
}

// ---- in-memory rate limiter (per process; documented as MVP scope) -----------
const buckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(identity: string, highCost: boolean): void {
  if (process.env.ASF_DISABLE_RATE_LIMIT === '1') return;
  const limit = highCost ? 5 : 60;
  const now = Date.now();
  const bucket = buckets.get(identity);
  if (!bucket || bucket.resetAt < now) {
    buckets.set(identity, { count: 1, resetAt: now + 60_000 });
    return;
  }
  if (bucket.count >= limit) {
    throw new ApiError('RATE_LIMITED', '请求过于频繁，请稍后重试', 429);
  }
  bucket.count += 1;
}

function isHighCost(method: string, segments: string[]): boolean {
  if (method !== 'POST') return false;
  const joined = segments.join('/');
  return /(discover|import|score|convert|build|audit|preview|release|rollback)$/.test(joined);
}

function encodeCursor(offset: number): string {
  return Buffer.from(`offset:${offset}`).toString('base64url');
}

function decodeCursor(cursor: string | null): number {
  if (!cursor) return 0;
  try {
    const text = Buffer.from(cursor, 'base64url').toString('utf8');
    if (!text.startsWith('offset:')) return 0;
    const n = Number(text.slice('offset:'.length));
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function jobSummary(job: Job) {
  return {
    id: job.id,
    project_id: job.projectId,
    type: job.type,
    status: job.status,
    priority: job.priority,
    payload: job.payload,
    result: job.result,
    attempts: job.attempts,
    max_attempts: job.maxAttempts,
    run_after: job.runAfter,
    locked_by: job.lockedBy,
    locked_until: job.lockedUntil,
    heartbeat_at: job.heartbeatAt,
    error_code: job.errorCode,
    error_message: job.errorMessage,
    idempotency_key: job.idempotencyKey,
    created_at: job.createdAt,
    started_at: job.startedAt,
    finished_at: job.finishedAt,
    poll_url: `/api/v1/jobs/${job.id}`,
  };
}

function acceptedJob(job: Job): ApiResult {
  return { status: 202, body: { job_id: job.id, status: job.status, poll_url: `/api/v1/jobs/${job.id}` } };
}

function projectSummary(project: Project) {
  return {
    id: project.id,
    name: project.name,
    slug: project.slug,
    status: project.status,
    site_type: project.siteType,
    framework: project.framework,
    primary_locale: project.primaryLocale,
    primary_keyword: project.primaryKeyword,
    risk_profile: project.riskProfile,
    value_proposition: project.valueProposition,
    production_url: project.productionUrl,
    repo_path: project.repoPath,
    created_at: project.createdAt,
    updated_at: project.updatedAt,
  };
}

export async function handleApiRequest(req: NextRequest, segments: string[]): Promise<Response> {
  const requestId = `req_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const method = req.method.toUpperCase();
  const path = req.nextUrl.pathname;

  try {
    const db = await getAdminDb();

    if (method === 'GET' && segments.length === 1 && segments[0] === 'health') {
      try {
        await db.execute(sql`select 1`);
        return NextResponse.json({
          status: 'ok',
          database: 'up',
          time: new Date().toISOString(),
          version: '0.1.0',
        });
      } catch {
        return NextResponse.json({ status: 'error', database: 'down', time: new Date().toISOString() }, { status: 503 });
      }
    }

    if (method === 'POST' && segments[0] === 'auth' && segments[1] === 'login') {
      const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
      const { email, password } = parseInput(loginSchema, await safeJson(req), '请输入邮箱和密码');
      if (!verifyCredentials(email, password)) {
        throw new ApiError('UNAUTHORIZED', '邮箱或密码不正确', 401);
      }
      const token = signSession(email.trim().toLowerCase());
      const response = NextResponse.json({ ok: true, admin: { email: email.trim().toLowerCase(), role: 'admin' } });
      response.cookies.set(SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: SESSION_MAX_AGE,
      });
      return response;
    }

    if (method === 'POST' && segments[0] === 'auth' && segments[1] === 'logout') {
      const response = NextResponse.json({ ok: true });
      response.cookies.set(SESSION_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
      return response;
    }

    const admin = authenticateRequest(req);
    if (!admin) throw new ApiError('UNAUTHORIZED', '请先登录', 401);

    if (method === 'GET' && segments[0] === 'auth' && segments[1] === 'me') {
      return NextResponse.json({ admin: { email: admin.email, role: admin.role, via: admin.via } });
    }

    checkRateLimit(admin.email, isHighCost(method, segments));

    let body: unknown = {};
    let bodyText = '';
    if (['POST', 'PUT', 'PATCH'].includes(method)) {
      bodyText = await req.text();
      if (Buffer.byteLength(bodyText, 'utf8') > 1_048_576) {
        throw new ApiError('PAYLOAD_TOO_LARGE', '请求体超过 1MB 上限', 413);
      }
      if (bodyText) {
        try {
          body = JSON.parse(bodyText);
        } catch {
          throw new ApiError('VALIDATION_ERROR', '请求体不是合法 JSON', 400);
        }
      }
    }

    const workspace = await getOrCreateDefaultWorkspace(db);

    const idemKey = req.headers.get('idempotency-key');
    let requestHash = '';
    if (method === 'POST' && idemKey) {
      if (idemKey.length < 8 || idemKey.length > 200) {
        throw new ApiError('VALIDATION_ERROR', 'Idempotency-Key 需要 8–200 字符', 400);
      }
      requestHash = createHash('sha256').update(`${method}\n${path}\n${bodyText}`).digest('hex');
      const [existing] = await db
        .select()
        .from(apiIdempotency)
        .where(
          and(
            eq(apiIdempotency.workspaceId, workspace.id),
            eq(apiIdempotency.method, method),
            eq(apiIdempotency.path, path),
            eq(apiIdempotency.key, idemKey),
          ),
        )
        .limit(1);
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new ApiError('CONFLICT', '同一个 Idempotency-Key 被用于不同的请求体', 409);
        }
        return NextResponse.json(existing.responseBody, { status: existing.responseStatus ?? 200 });
      }
    }

    const ctx: ApiContext = {
      req,
      method,
      segments,
      body,
      bodyText,
      admin,
      workspaceId: workspace.id,
      requestId,
      db,
    };
    const result = await dispatch(ctx);
    const status = result.status ?? 200;

    if (idemKey && method === 'POST' && status < 400) {
      await db
        .insert(apiIdempotency)
        .values({
          workspaceId: workspace.id,
          method,
          path,
          key: idemKey,
          requestHash,
          responseStatus: status,
          responseBody: result.body as Record<string, unknown>,
        })
        .onConflictDoNothing();
    }
    return NextResponse.json(result.body, { status });
  } catch (error) {
    if (error instanceof ApiError) {
      return apiErrorResponse(error.status, error.code, error.message, requestId, error.details);
    }
    if (error instanceof WorkflowError) {
      return apiErrorResponse(error.status, error.code, error.message, requestId, error.details);
    }
    if (error instanceof z.ZodError) {
      return apiErrorResponse(400, 'VALIDATION_ERROR', '请求参数校验失败', requestId, zodIssues(error));
    }
    console.error(`[api ${requestId}]`, error instanceof Error ? error.message : String(error));
    return apiErrorResponse(500, 'INTERNAL_ERROR', '服务器内部错误', requestId);
  }
}

async function safeJson(req: NextRequest): Promise<unknown> {
  const text = await req.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError('VALIDATION_ERROR', '请求体不是合法 JSON', 400);
  }
}

async function getProjectOr404(db: Database, id: string): Promise<Project> {
  const [row] = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  if (!row) throw new ApiError('NOT_FOUND', `项目不存在: ${id}`, 404);
  return row;
}

async function projectDetail(c: ApiContext, id: string) {
  const db = c.db;
  const project = await getProjectOr404(db, id);
  const pages = await db.select().from(pagesTable).where(eq(pagesTable.projectId, id)).orderBy(pagesTable.slug);
  const allAudits = await db.select().from(audits).where(eq(audits.projectId, id)).orderBy(desc(audits.createdAt)).limit(60);
  const latestByType: Record<string, unknown> = {};
  for (const type of ['seo', 'geo', 'compliance'] as const) {
    latestByType[type] = allAudits.find((a) => a.auditType === type) ?? null;
  }
  const deploymentRows = await db.select().from(deployments).where(eq(deployments.projectId, id)).orderBy(desc(deployments.createdAt)).limit(30);
  const eventRows = await db.select().from(projectEvents).where(eq(projectEvents.projectId, id)).orderBy(desc(projectEvents.createdAt)).limit(60);
  const jobRows = await db.select().from(jobs).where(eq(jobs.projectId, id)).orderBy(desc(jobs.createdAt)).limit(30);
  const runRows = await db
    .select()
    .from(agentRuns)
    .where(eq(agentRuns.projectId, id))
    .orderBy(desc(agentRuns.createdAt))
    .limit(30);
  let gate: unknown;
  try {
    const evaluation = await evaluateProjectReleaseGate(db, id);
    gate = { allowed: evaluation.gate.allowed, blockers: evaluation.gate.blockers, checks: evaluation.gate.checks };
  } catch {
    gate = null;
  }
  let outcome: unknown = null;
  try {
    outcome = await computeProjectOutcome(db, project);
  } catch {
    outcome = null;
  }
  return {
    project: { ...projectSummary(project), brief: project.brief, config: project.config },
    pages,
    latest_audits: latestByType,
    outcome,
    audits: allAudits.map((a) => ({
      id: a.id,
      audit_type: a.auditType,
      decision: a.decision,
      score: a.score,
      ruleset_version: a.rulesetVersion,
      created_at: a.createdAt,
    })),
    deployments: deploymentRows,
    events: eventRows,
    jobs: jobRows.map(jobSummary),
    agent_runs: runRows,
    gate,
  };
}

async function dispatch(c: ApiContext): Promise<ApiResult> {
  const { method, segments: s, db, workspaceId, body } = c;

  // ---------------- opportunities ----------------
  if (s[0] === 'opportunities') {
    if (s.length === 1 && method === 'GET') {
      const url = c.req.nextUrl;
      const limitRaw = Number(url.searchParams.get('limit') ?? 20);
      const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(1, Math.trunc(limitRaw)), 100) : 20;
      const offset = decodeCursor(url.searchParams.get('cursor'));
      const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
      const decisionFilter = url.searchParams.get('decision');
      const kws = await db
        .select()
        .from(keywordsTable)
        .where(eq(keywordsTable.workspaceId, workspaceId))
        .orderBy(desc(keywordsTable.createdAt));

      const items: Array<Record<string, unknown>> = [];
      for (const kw of kws) {
        if (q && !kw.keyword.toLowerCase().includes(q)) continue;
        const [opp] = await db
          .select()
          .from(opportunities)
          .where(eq(opportunities.keywordId, kw.id))
          .orderBy(desc(opportunities.evaluatedAt))
          .limit(1);
        if (decisionFilter && opp?.decision !== decisionFilter) continue;
        items.push({
          id: opp?.id ?? kw.id,
          keyword_id: kw.id,
          opportunity_id: opp?.id ?? null,
          keyword: kw.keyword,
          normalized_keyword: kw.normalizedKeyword,
          locale: kw.locale,
          country: kw.country,
          intent: kw.intent,
          volume: kw.volume,
          cpc: kw.cpc,
          difficulty: kw.difficulty,
          provider: kw.provider,
          provider_record_id: kw.providerRecordId,
          metrics_as_of: kw.metricsAsOf,
          confidence: kw.confidence,
          serp_snapshot: kw.serpSnapshot,
          created_at: kw.createdAt,
          decision: opp?.decision ?? null,
          score: opp?.score ?? null,
          subscores: opp?.subscores ?? null,
          rationale: opp?.rationale ?? null,
          risk_flags: opp?.riskFlags ?? [],
          missing_data: opp?.missingData ?? [],
          business_model: opp?.businessModel ?? [],
          build_scope: opp?.buildScope ?? null,
          created_project_id: opp?.createdProjectId ?? null,
          evaluated_at: opp?.evaluatedAt ?? null,
        });
      }
      return {
        body: {
          items: items.slice(offset, offset + limit),
          next_cursor: items.length > offset + limit ? encodeCursor(offset + limit) : null,
        },
      };
    }

    if (s.length === 2 && s[1] === 'discover' && method === 'POST') {
      const data = parseInput(DiscoverRequestSchema, body);
      const job = await enqueueJob(db, {
        workspaceId,
        type: 'discover_keywords',
        payload: data as unknown as Record<string, unknown>,
        priority: 70,
        idempotencyKey: c.req.headers.get('idempotency-key') ?? undefined,
      });
      return acceptedJob(job);
    }

    if (s.length === 2 && s[1] === 'import' && method === 'POST') {
      const data = parseInput(ImportRequestSchema, body);
      let items: unknown[];
      if (data.format === 'csv') {
        try {
          items = parseKeywordCsv(data.csv, { locale: data.locale, country: data.country });
        } catch (error) {
          throw new ApiError('VALIDATION_ERROR', error instanceof Error ? error.message : 'CSV 解析失败', 400);
        }
      } else {
        items = data.items;
      }
      const result = await importKeywords(db, workspaceId, items);
      return {
        status: 201,
        body: {
          imported_count: result.imported,
          skipped_count: result.skipped,
          error_count: result.errors.length,
          errors: result.errors.slice(0, 20),
          keyword_ids: result.ids,
        },
      };
    }

    const oppId = s[1];
    if (s.length === 3 && s[2] === 'score' && method === 'POST') {
      const found = await getKeywordByOpportunityOrKeywordId(db, oppId);
      if (!found) throw new ApiError('NOT_FOUND', '关键词/机会不存在', 404);
      const job = await enqueueJob(db, {
        workspaceId,
        type: 'score_opportunity',
        payload: { keywordId: found.keyword.id },
        priority: 70,
        idempotencyKey: c.req.headers.get('idempotency-key') ?? undefined,
      });
      return acceptedJob(job);
    }

    if (s.length === 3 && s[2] === 'convert' && method === 'POST') {
      const data = parseInput(ConvertRequestSchema, body);
      const result = await convertOpportunityToProject(db, workspaceId, oppId, data, c.admin.email);
      return {
        status: 201,
        body: {
          project_id: result.project.id,
          project_slug: result.project.slug,
          job_id: result.job.id,
          status: result.job.status,
          poll_url: `/api/v1/jobs/${result.job.id}`,
        },
      };
    }
  }

  // ---------------- projects ----------------
  if (s[0] === 'projects') {
    if (s.length === 1 && method === 'GET') {
      const rows = await db.select().from(projects).where(eq(projects.workspaceId, workspaceId)).orderBy(desc(projects.createdAt));
      return { body: { items: rows.map(projectSummary), next_cursor: null } };
    }
    if (s.length === 1 && method === 'POST') {
      const schema = z.object({
        name: z.string().min(2).max(120),
        slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60),
        site_type: SiteTypeSchema,
        framework: FrameworkSchema.default('astro'),
        locale: z.string().min(2).default('en-US'),
        primary_keyword: z.string().max(200).optional(),
      });
      const data = parseInput(schema, body);
      const project = await createDraftProject(db, workspaceId, {
        name: data.name,
        slug: data.slug,
        siteType: data.site_type,
        framework: data.framework,
        locale: data.locale,
        primaryKeyword: data.primary_keyword,
      });
      return { status: 201, body: { project: projectSummary(project) } };
    }

    const projectId = s[1];
    if (s.length === 2 && method === 'GET') {
      return { body: await projectDetail(c, projectId) };
    }

    if (s.length === 3 && method === 'GET') {
      if (s[2] === 'pages') {
        const rows = await db.select().from(pagesTable).where(eq(pagesTable.projectId, projectId)).orderBy(pagesTable.slug);
        return { body: { items: rows } };
      }
      if (s[2] === 'audits') {
        const rows = await db.select().from(audits).where(eq(audits.projectId, projectId)).orderBy(desc(audits.createdAt)).limit(100);
        return { body: { items: rows } };
      }
      if (s[2] === 'deployments') {
        const rows = await db.select().from(deployments).where(eq(deployments.projectId, projectId)).orderBy(desc(deployments.createdAt)).limit(100);
        return { body: { items: rows } };
      }
      if (s[2] === 'events') {
        const rows = await db.select().from(projectEvents).where(eq(projectEvents.projectId, projectId)).orderBy(desc(projectEvents.createdAt)).limit(100);
        return { body: { items: rows } };
      }
      if (s[2] === 'jobs') {
        const rows = await db.select().from(jobs).where(eq(jobs.projectId, projectId)).orderBy(desc(jobs.createdAt)).limit(100);
        return { body: { items: rows.map(jobSummary) } };
      }
      if (s[2] === 'metrics') {
        const url = c.req.nextUrl;
        const source = url.searchParams.get('source');
        const rows = await db
          .select()
          .from(metricsTable)
          .where(eq(metricsTable.projectId, projectId))
          .orderBy(desc(metricsTable.metricDate))
          .limit(500);
        const filtered = source ? rows.filter((r) => r.metricSource === source) : rows;
        return { body: { items: filtered } };
      }
      if (s[2] === 'outcome') {
        const project = await getProjectOr404(db, projectId);
        return { body: await computeProjectOutcome(db, project) };
      }
    }

    if (s.length === 3 && method === 'POST') {
      const project = await getProjectOr404(db, projectId);
      const action = s[2];

      if (action === 'metrics') {
        const parsedMetrics = parseInput(MetricsImportRequestSchema, body, '指标数据格式不正确');
        let rows;
        if (parsedMetrics.format === 'csv') {
          try {
            rows = parseMetricsCsv(parsedMetrics.csv);
          } catch (error) {
            throw new ApiError('VALIDATION_ERROR', error instanceof Error ? error.message : '指标 CSV 解析失败', 400);
          }
        } else {
          rows = parsedMetrics.rows;
        }
        if (rows.length === 0) throw new ApiError('VALIDATION_ERROR', '没有可导入的指标行', 400);
        const result = await importMetrics(db, workspaceId, projectId, rows);
        return { status: 201, body: { imported: result.upserted, dates: result.dates, sources: result.sources } };
      }

      if (action === 'build') {
        const data = parseInput(BuildRequestSchema, body);
        if (!getProjectSpec(project)) throw new ApiError('INVALID_STATE', 'SiteSpec 尚未生成，请等待架构任务完成', 409);
        if (project.status === 'paused') throw new ApiError('INVALID_STATE', '项目已暂停，不能创建构建任务', 409);
        if (!canTransition(project.status, 'generating')) {
          throw new ApiError('INVALID_STATE', `当前状态 ${project.status} 不能开始构建`, 409);
        }
        const active = await findActiveJob(db, projectId, ['build_project']);
        if (active) return acceptedJob(active);
        const job = await enqueueJob(db, {
          workspaceId,
          projectId,
          type: 'build_project',
          payload: { ...data, source: 'api' } as unknown as Record<string, unknown>,
          priority: 60,
          idempotencyKey: c.req.headers.get('idempotency-key') ?? undefined,
        });
        return acceptedJob(job);
      }

      if (action === 'audit') {
        const data = parseInput(AuditRequestSchema, body);
        if (project.status === 'paused') throw new ApiError('INVALID_STATE', '项目已暂停', 409);
        if (project.status !== 'auditing' && !canTransition(project.status, 'auditing')) {
          throw new ApiError('INVALID_STATE', `当前状态 ${project.status} 不能重新审计`, 409);
        }
        const job = await enqueueJob(db, {
          workspaceId,
          projectId,
          type: 'audit_project',
          payload: { audit_types: data.audit_types, trigger: 'api' },
          priority: 60,
          idempotencyKey: c.req.headers.get('idempotency-key') ?? undefined,
        });
        return acceptedJob(job);
      }

      if (action === 'preview') {
        if (!['preview_ready', 'release_ready'].includes(project.status)) {
          throw new ApiError('INVALID_STATE', `当前状态 ${project.status} 不能运行 Preview 冒烟`, 409);
        }
        const job = await enqueueJob(db, {
          workspaceId,
          projectId,
          type: 'preview_project',
          payload: { create_preview: true },
          priority: 60,
          idempotencyKey: c.req.headers.get('idempotency-key') ?? undefined,
        });
        return acceptedJob(job);
      }

      if (action === 'release') {
        const data = parseInput(ReleaseRequestSchema, body);
        if (project.status !== 'release_ready') {
          throw new ApiError('INVALID_STATE', `当前状态 ${project.status} 不能发布，必须先通过审计与预览门禁`, 409);
        }
        const evaluation = await evaluateProjectReleaseGate(db, projectId, {
          humanApproval: Boolean(data.approval_reason),
        });
        if (!evaluation.gate.allowed) {
          throw new ApiError(
            'GATE_BLOCKED',
            `发布门禁未通过：${evaluation.gate.blockers.join(', ')}`,
            409,
            evaluation.gate.blockers,
          );
        }
        const job = await enqueueJob(db, {
          workspaceId,
          projectId,
          type: 'release_project',
          payload: { approval_reason: data.approval_reason, create_github_pr: data.create_github_pr },
          priority: 55,
          idempotencyKey: c.req.headers.get('idempotency-key') ?? undefined,
        });
        return acceptedJob(job);
      }

      if (action === 'pause') {
        const data = parseInput(PauseRequestSchema, body);
        if (project.status === 'paused') throw new ApiError('INVALID_STATE', '项目已经暂停', 409);
        if (!canTransition(project.status, 'paused')) {
          throw new ApiError('INVALID_STATE', `当前状态 ${project.status} 不能暂停`, 409);
        }
        const updated = await transitionProject({
          db,
          projectId,
          to: 'paused',
          actorType: 'admin',
          actorId: c.admin.email,
          message: data.reason ?? '管理员暂停项目',
        });
        return { body: { project: projectSummary(updated) } };
      }

      if (action === 'resume') {
        if (project.status !== 'paused') throw new ApiError('INVALID_STATE', '项目未暂停', 409);
        const brief = (project.brief ?? {}) as Record<string, unknown>;
        const target = typeof brief.paused_from === 'string' ? brief.paused_from : 'spec_ready';
        const parsedTarget = ProjectStatusSchema.safeParse(target);
        const to = parsedTarget.success && parsedTarget.data !== 'paused' ? parsedTarget.data : 'spec_ready';
        const updated = await transitionProject({
          db,
          projectId,
          to: to as ProjectStatus,
          actorType: 'admin',
          actorId: c.admin.email,
          message: '管理员恢复项目',
        });
        return { body: { project: projectSummary(updated) } };
      }

      if (action === 'rollback') {
        const data = parseInput(RollbackRequestSchema, body);
        const job = await enqueueJob(db, {
          workspaceId,
          projectId,
          type: 'rollback_project',
          payload: data as unknown as Record<string, unknown>,
          priority: 55,
          idempotencyKey: c.req.headers.get('idempotency-key') ?? undefined,
        });
        return acceptedJob(job);
      }
    }
  }

  // ---------------- jobs ----------------
  if (s[0] === 'jobs') {
    if (s.length === 1 && method === 'GET') {
      const url = c.req.nextUrl;
      const status = url.searchParams.get('status');
      const rows = await db
        .select()
        .from(jobs)
        .where(
          status
            ? and(eq(jobs.workspaceId, workspaceId), sql`${jobs.status} = ${status}`)
            : eq(jobs.workspaceId, workspaceId),
        )
        .orderBy(desc(jobs.createdAt))
        .limit(100);
      return { body: { items: rows.map(jobSummary) } };
    }
    if (s.length === 2 && method === 'GET') {
      const job = await getJobById(db, s[1]);
      if (!job || job.workspaceId !== workspaceId) throw new ApiError('NOT_FOUND', '任务不存在', 404);
      return { body: { job: jobSummary(job) } };
    }
    if (s.length === 3 && s[2] === 'cancel' && method === 'POST') {
      const job = await cancelJob(db, s[1]);
      if (!job) throw new ApiError('CONFLICT', '任务不存在或当前状态不能取消（仅 queued / retry_wait 可取消）', 409);
      return { body: { job: jobSummary(job) } };
    }
    if (s.length === 3 && s[2] === 'retry' && method === 'POST') {
      const job = await retryJob(db, s[1]);
      if (!job) throw new ApiError('CONFLICT', '任务不存在或不是 failed 状态', 409);
      return { body: { job: jobSummary(job) } };
    }
  }

  // ---------------- growth / freshness / keyword clusters ----------------
  if (s[0] === 'growth' && s.length === 1 && method === 'GET') {
    const rows = await db.select().from(projects).where(eq(projects.workspaceId, workspaceId)).orderBy(desc(projects.createdAt));
    const items = [];
    for (const p of rows) {
      const outcome = await computeProjectOutcome(db, p);
      items.push({ id: p.id, name: p.name, slug: p.slug, status: p.status, primary_keyword: p.primaryKeyword, outcome });
    }
    return { body: { items } };
  }

  if (s[0] === 'freshness' && s.length === 1 && method === 'GET') {
    const kws = await db.select().from(keywordsTable).where(eq(keywordsTable.workspaceId, workspaceId));
    const items = kws
      .map((k) => ({
        keyword_id: k.id,
        keyword: k.keyword,
        locale: k.locale,
        window_start: k.windowStart,
        window_expire_at: k.windowExpireAt,
        event_name: k.eventName,
        ...computeFreshness(k.windowStart, k.windowExpireAt, k.seasonality, k.eventName),
      }))
      .filter((x) => x.state !== 'unknown');
    return { body: { items } };
  }

  if (s[0] === 'keyword-clusters' && s.length === 1 && method === 'GET') {
    const rows = await db.select().from(projects).where(eq(projects.workspaceId, workspaceId));
    const groups = new Map<string, typeof rows>();
    for (const p of rows) {
      const key = (p.primaryKeyword ?? 'unknown').toLowerCase();
      groups.set(key, [...(groups.get(key) ?? []), p]);
    }
    const items = [...groups.entries()]
      .filter(([, list]) => list.length >= 1)
      .map(([keyword, list]) => ({
        keyword,
        projects: list.map((p) => ({
          id: p.id,
          name: p.name,
          slug: p.slug,
          status: p.status,
          locale: p.primaryLocale,
        })),
      }));
    return { body: { items } };
  }

  // ---------------- extras for the admin UI ----------------
  if (s[0] === 'agent-runs' && s.length === 1 && method === 'GET') {
    const rows = await db
      .select()
      .from(agentRuns)
      .where(eq(agentRuns.workspaceId, workspaceId))
      .orderBy(desc(agentRuns.createdAt))
      .limit(100);
    return { body: { items: rows } };
  }

  throw new ApiError('NOT_FOUND', `接口不存在: ${c.method} /api/v1/${s.join('/')}`, 404);
}
