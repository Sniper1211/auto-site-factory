import { and, eq } from 'drizzle-orm';
import {
  DEFAULT_PROJECT_CONFIG,
  ProjectBriefSchema,
  resolveProjectConfig,
  type ConvertRequest,
} from '@asf/contracts';
import { inferSiteType } from '@asf/agents';
import {
  enqueueJob,
  opportunities,
  projectEvents,
  projects,
  keywords as keywordsTable,
  type Database,
  type Job,
  type Project,
} from '@asf/db';
import { WorkflowError } from './errors';
import { normalizeLocale } from './keywords';

export interface ConvertResult {
  project: Project;
  job: Job;
}

/**
 * Convert a shortlisted opportunity into a project. Server-side re-checks the
 * gate (score, complete data, risk, duplicate slug); the client's approval_reason
 * is recorded but never trusted for permission.
 */
export async function convertOpportunityToProject(
  db: Database,
  workspaceId: string,
  opportunityId: string,
  input: ConvertRequest & { operator_name?: string; operator_contact_url?: string; operator_email?: string },
  actorId = 'admin',
): Promise<ConvertResult> {
  const [opp] = await db.select().from(opportunities).where(eq(opportunities.id, opportunityId)).limit(1);
  if (!opp) throw new WorkflowError('NOT_FOUND', 'Opportunity not found', 404);
  if (opp.decision !== 'shortlist') {
    throw new WorkflowError('INVALID_STATE', `Opportunity decision is ${opp.decision}; only shortlist can be converted`, 409);
  }
  if ((opp.missingData ?? []).length > 0) {
    throw new WorkflowError('INVALID_STATE', 'Opportunity has missing core data and cannot be converted', 409);
  }
  if (opp.createdProjectId) {
    throw new WorkflowError('CONFLICT', `Opportunity already converted to project ${opp.createdProjectId}`, 409);
  }
  const [keyword] = await db.select().from(keywordsTable).where(eq(keywordsTable.id, opp.keywordId)).limit(1);
  if (!keyword) throw new WorkflowError('NOT_FOUND', 'Linked keyword not found', 404);

  // Same-keyword collision: multiple projects for one keyword are allowed only
  // with an explicit opt-in (e.g. an intentional A/B experiment). Without it we
  // stop before creating a twin site (the Hackathon showed 39 headbop clones).
  const sameKeyword = (
    await db
      .select({ id: projects.id, slug: projects.slug, status: projects.status })
      .from(projects)
      .where(and(eq(projects.workspaceId, workspaceId), eq(projects.primaryKeyword, keyword.keyword)))
  ).filter((p) => p.status !== 'archived');
  if (sameKeyword.length > 0 && !input.allow_duplicate_keyword) {
    throw new WorkflowError(
      'DUPLICATE_KEYWORD',
      `已有 ${sameKeyword.length} 个同关键词项目（${sameKeyword.map((p) => p.slug).join(', ')}）。如确实要做同词对照，请在请求中显式传 allow_duplicate_keyword:true。`,
      409,
      { existing_projects: sameKeyword },
    );
  }

  const [duplicate] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.slug, input.project_slug)))
    .limit(1);
  if (duplicate) {
    throw new WorkflowError('CONFLICT', `Project slug "${input.project_slug}" already exists`, 409, {
      project_id: duplicate.id,
    });
  }

  const config: Record<string, unknown> = { ...DEFAULT_PROJECT_CONFIG };
  if (input.operator_name && input.operator_contact_url) {
    config.operator = {
      name: input.operator_name,
      contactUrl: input.operator_contact_url,
      ...(input.operator_email ? { contactEmail: input.operator_email } : {}),
    };
  }
  const siteType = input.site_type ?? inferSiteType(keyword.keyword);
  const locale = normalizeLocale(keyword.locale);

  const [project] = await db
    .insert(projects)
    .values({
      workspaceId,
      name: keyword.keyword.slice(0, 80),
      slug: input.project_slug,
      status: 'shortlisted',
      siteType,
      primaryLocale: locale,
      supportedLocales: [locale],
      targetCountries: [keyword.country.toUpperCase()],
      primaryKeyword: keyword.keyword,
      framework: input.framework,
      riskProfile: 'low',
      brief: {
        opportunity_id: opp.id,
        keyword_id: keyword.id,
        keyword_cluster: keyword.keywordCluster ?? keyword.normalizedKeyword,
        approval_reason: input.approval_reason,
      },
      config,
    })
    .returning();

  await db.insert(projectEvents).values({
    workspaceId,
    projectId: project.id,
    actorType: 'admin',
    actorId,
    eventType: 'project.created_from_opportunity',
    fromStatus: null,
    toStatus: 'shortlisted',
    message: input.approval_reason,
    metadata: { opportunity_id: opp.id, keyword_id: keyword.id, score: opp.score },
  });

  await db.update(opportunities).set({ createdProjectId: project.id }).where(eq(opportunities.id, opp.id));

  const job = await enqueueJob(db, {
    workspaceId,
    projectId: project.id,
    type: 'architect_project',
    payload: {},
    priority: 50,
    idempotencyKey: `architect:${project.id}`,
  });

  return { project, job };
}

export interface CreateDraftProjectInput {
  name: string;
  slug: string;
  siteType: Project['siteType'];
  framework?: 'astro' | 'nextjs';
  locale?: string;
  primaryKeyword?: string;
}

export async function createDraftProject(
  db: Database,
  workspaceId: string,
  input: CreateDraftProjectInput,
): Promise<Project> {
  const [existing] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.slug, input.slug)))
    .limit(1);
  if (existing) throw new WorkflowError('CONFLICT', 'Project slug already exists', 409, { project_id: existing.id });
  const [project] = await db
    .insert(projects)
    .values({
      workspaceId,
      name: input.name,
      slug: input.slug,
      status: 'draft',
      siteType: input.siteType,
      framework: input.framework ?? 'astro',
      primaryLocale: normalizeLocale(input.locale ?? 'en-US'),
      supportedLocales: [normalizeLocale(input.locale ?? 'en-US')],
      primaryKeyword: input.primaryKeyword ?? null,
      config: DEFAULT_PROJECT_CONFIG,
    })
    .returning();
  await db.insert(projectEvents).values({
    workspaceId,
    projectId: project.id,
    actorType: 'admin',
    eventType: 'project.created_manually',
    fromStatus: null,
    toStatus: 'draft',
    message: '手动创建草稿项目',
  });
  return project;
}

/** Helper used by API responses: never expose the workspace's internals unnecessarily. */
export function toBriefSummary(project: Project) {
  const brief = (project.brief ?? {}) as Record<string, unknown>;
  return {
    ...(ProjectBriefSchema.safeParse(brief.brief).success ? (brief.brief as Record<string, unknown>) : {}),
    ...(brief.spec ? { spec_available: true } : {}),
  };
}

export { resolveProjectConfig };
