import { and, desc, eq } from 'drizzle-orm';
import { RollbackProjectPayloadSchema } from '@asf/contracts';
import {
  deployments,
  projects,
  recordProjectEvent,
  type Job,
} from '@asf/db';
import type { WorkflowContext } from './context';
import { WorkflowError } from './errors';

/**
 * Roll back to a previously known-good production deployment record. The MVP
 * creates a new deployment record pointing at the old commit/URL (so the audit
 * trail stays append-only) and restores projects.production_url. This is a
 * logical rollback over recorded deployments; provider-side promotion can be
 * layered on later without changing the audit trail.
 */
export async function handleRollbackProject(
  ctx: WorkflowContext,
  job: Job,
): Promise<Record<string, unknown>> {
  if (!job.projectId) throw new WorkflowError('INVALID_STATE', 'rollback_project requires project_id');
  const parsed = RollbackProjectPayloadSchema.safeParse(job.payload);
  if (!parsed.success) throw new WorkflowError('VALIDATION_ERROR', 'Invalid rollback payload');
  const payload = parsed.data;

  const [project] = await ctx.db.select().from(projects).where(eq(projects.id, job.projectId)).limit(1);
  if (!project) throw new WorkflowError('NOT_FOUND', 'Project not found', 404);

  const production = await ctx.db
    .select()
    .from(deployments)
    .where(
      and(
        eq(deployments.projectId, project.id),
        eq(deployments.environment, 'production'),
        eq(deployments.status, 'ready'),
      ),
    )
    .orderBy(desc(deployments.createdAt));

  let target = payload.to_deployment_id
    ? production.find((d) => d.id === payload.to_deployment_id)
    : payload.to_commit_sha
      ? production.find((d) => d.commitSha === payload.to_commit_sha)
      : undefined;

  if (!target && !payload.to_deployment_id && !payload.to_commit_sha) {
    // Default: most recent ready deployment whose commit differs from the latest.
    const latest = production[0];
    target = production.find((d) => latest && d.commitSha !== latest.commitSha) ?? production[1];
  }
  if (!target) {
    throw new WorkflowError(
      'NO_ROLLBACK_TARGET',
      'No earlier healthy production deployment is recorded for this project',
      409,
    );
  }

  const [record] = await ctx.db
    .insert(deployments)
    .values({
      workspaceId: project.workspaceId,
      projectId: project.id,
      provider: target.provider,
      environment: 'production',
      status: 'ready',
      commitSha: target.commitSha,
      deploymentUrl: target.deploymentUrl,
      initiatedBy: `rollback:${job.id}`,
      auditId: target.auditId,
      providerDeploymentId: target.providerDeploymentId,
      error: null,
      completedAt: new Date(),
    })
    .returning();

  await ctx.db
    .update(projects)
    .set({ productionUrl: target.deploymentUrl, updatedAt: new Date() })
    .where(eq(projects.id, project.id));

  await recordProjectEvent(ctx.db, {
    workspaceId: project.workspaceId,
    projectId: project.id,
    jobId: job.id,
    eventType: 'deployment.rolled_back',
    actorType: 'admin',
    actorId: 'admin',
    message: payload.reason,
    metadata: {
      to_deployment_id: target.id,
      new_deployment_record_id: record.id,
      commit_sha: target.commitSha,
      deployment_url: target.deploymentUrl,
    },
  });

  return {
    status: 'rolled_back',
    deploymentId: record.id,
    commitSha: target.commitSha,
    deploymentUrl: target.deploymentUrl,
  };
}
