import { eq } from 'drizzle-orm';
import { ProjectBriefSchema, resolveProjectConfig, type SiteSpec } from '@asf/contracts';
import { runSiteArchitectAgent } from '@asf/agents';
import { projects, transitionProject, type Job, type Project } from '@asf/db';
import type { WorkflowContext } from './context';
import { WorkflowError } from './errors';

export function getOperatorFromEnvOrConfig(project: Project): {
  name: string;
  contactUrl: string;
  contactEmail?: string;
} {
  const config = (project.config ?? {}) as Record<string, unknown>;
  const op = (config.operator ?? {}) as Record<string, unknown>;
  const name =
    (typeof op.name === 'string' && op.name) ||
    process.env.OPERATOR_NAME ||
    process.env.SITE_OPERATOR_NAME ||
    '';
  const contactUrl =
    (typeof op.contactUrl === 'string' && op.contactUrl) ||
    process.env.OPERATOR_CONTACT_URL ||
    process.env.SITE_OPERATOR_CONTACT_URL ||
    '';
  const contactEmail =
    (typeof op.contactEmail === 'string' && op.contactEmail) || process.env.OPERATOR_EMAIL || undefined;
  return { name, contactUrl, contactEmail };
}

/** Job handler: shortlisted → SiteSpec → spec_ready. */
export async function handleArchitectProject(
  ctx: WorkflowContext,
  job: Job,
): Promise<Record<string, unknown>> {
  if (!job.projectId) throw new WorkflowError('INVALID_STATE', 'architect_project requires project_id');
  const [project] = await ctx.db.select().from(projects).where(eq(projects.id, job.projectId)).limit(1);
  if (!project) throw new WorkflowError('NOT_FOUND', `Project not found: ${job.projectId}`, 404);
  if (!['shortlisted', 'failed'].includes(project.status)) {
    throw new WorkflowError('INVALID_STATE', `Project status ${project.status} cannot be architected`, 409);
  }

  const operator = getOperatorFromEnvOrConfig(project);
  if (!operator.name || !operator.contactUrl) {
    throw new WorkflowError(
      'OPERATOR_REQUIRED',
      'Operator details are required before generating a site: provide operator_name + operator_contact_url on convert, or set OPERATOR_NAME / OPERATOR_CONTACT_URL.',
      400,
    );
  }

  const brief = (project.brief ?? {}) as Record<string, unknown>;
  const keyword = project.primaryKeyword ?? (typeof brief.primary_keyword === 'string' ? brief.primary_keyword : '');
  if (!keyword) throw new WorkflowError('INVALID_STATE', 'Project has no primary keyword');

  const architect = await runSiteArchitectAgent({
    db: ctx.db,
    llm: ctx.llm,
    workspaceId: project.workspaceId,
    projectId: project.id,
    jobId: job.id,
    projectSlug: project.slug,
    primaryKeyword: keyword,
    locale: project.primaryLocale,
    countries: project.targetCountries.length ? project.targetCountries : ['US'],
    operatorName: operator.name,
    contactUrl: operator.contactUrl,
    contactEmail: operator.contactEmail,
    baseUrl: ctx.siteBaseUrl,
    riskProfile: project.riskProfile,
  });
  const spec: SiteSpec = architect.output;

  const briefCore = ProjectBriefSchema.parse({
    site_name: spec.siteName,
    site_slug: spec.projectSlug,
    site_type: spec.siteType,
    primary_locale: spec.primaryLocale,
    supported_locales: spec.supportedLocales ?? [spec.primaryLocale],
    target_countries: spec.targetCountries,
    primary_keyword: keyword,
    audience: spec.audience,
    user_problem: spec.userProblem,
    value_proposition: spec.valueProposition,
    core_features: spec.features.map((f) => f.name),
    monetization_model: spec.monetization,
    risk_profile: spec.riskProfile,
    framework: spec.framework,
  });

  const config = resolveProjectConfig(project.config);
  const mergedConfig = {
    ...config,
    ...(spec.robotsPolicy ? { robots_policy: spec.robotsPolicy } : {}),
  };

  await ctx.db
    .update(projects)
    .set({
      name: spec.siteName,
      siteType: spec.siteType,
      primaryLocale: spec.primaryLocale,
      supportedLocales: spec.supportedLocales ?? [spec.primaryLocale],
      targetCountries: spec.targetCountries,
      framework: spec.framework,
      riskProfile: spec.riskProfile,
      valueProposition: spec.valueProposition,
      brief: { ...brief, brief: briefCore, spec, site_url: ctx.siteBaseUrl },
      config: mergedConfig,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, project.id));

  const updated = await transitionProject({
    db: ctx.db,
    projectId: project.id,
    to: 'spec_ready',
    actorType: 'agent',
    actorId: 'site-architect',
    jobId: job.id,
    message: 'SiteSpec 已生成并通过 Zod 校验',
    metadata: { agent_run_id: architect.runId, prompt_version: 'see agent_runs', pages: spec.pages.length },
  });

  return { projectId: project.id, status: updated.status, pages: spec.pages.length, runId: architect.runId };
}
