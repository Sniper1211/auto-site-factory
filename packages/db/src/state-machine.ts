import { eq, desc, and } from 'drizzle-orm';
import type { ActorType, ProjectStatus } from '@asf/contracts';
import type { Database } from './client';
import { deployments, projectEvents, projects, type Deployment, type Project } from './schema';

/**
 * Server-side project state machine (PRD §2.3). Clients can never write status.
 * All transitions go through transitionProject() which records a project_event.
 */
export const ALLOWED_TRANSITIONS: Record<ProjectStatus, ProjectStatus[]> = {
  draft: ['researching', 'failed', 'archived'],
  researching: ['scored', 'failed', 'paused', 'archived'],
  scored: ['shortlisted', 'failed', 'paused', 'archived'],
  shortlisted: ['spec_ready', 'failed', 'paused', 'archived'],
  spec_ready: ['generating', 'auditing', 'failed', 'paused', 'archived'],
  generating: ['auditing', 'blocked', 'failed', 'paused'],
  auditing: ['blocked', 'preview_ready', 'release_ready', 'generating', 'failed', 'paused'],
  blocked: ['generating', 'auditing', 'failed', 'paused', 'archived'],
  preview_ready: ['release_ready', 'auditing', 'blocked', 'generating', 'failed', 'paused'],
  release_ready: ['deployed', 'auditing', 'blocked', 'failed', 'paused'],
  deployed: ['monitoring', 'maintenance', 'failed', 'paused'],
  monitoring: ['maintenance', 'failed', 'paused', 'archived'],
  maintenance: ['monitoring', 'failed', 'paused', 'archived'],
  failed: ['paused', 'archived', 'generating', 'auditing', 'spec_ready', 'blocked'],
  paused: [
    'draft',
    'researching',
    'scored',
    'shortlisted',
    'spec_ready',
    'generating',
    'auditing',
    'blocked',
    'preview_ready',
    'release_ready',
    'deployed',
    'monitoring',
    'maintenance',
    'archived',
  ],
  archived: [],
};

export class InvalidProjectTransitionError extends Error {
  readonly from: ProjectStatus;
  readonly to: ProjectStatus;
  constructor(from: ProjectStatus, to: ProjectStatus) {
    super(`Invalid project state transition: ${from} -> ${to}`);
    this.name = 'InvalidProjectTransitionError';
    this.from = from;
    this.to = to;
  }
}

export function canTransition(from: ProjectStatus, to: ProjectStatus): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertTransition(from: ProjectStatus, to: ProjectStatus): void {
  if (!canTransition(from, to)) throw new InvalidProjectTransitionError(from, to);
}

export interface TransitionProjectInput {
  db: Database;
  projectId: string;
  to: ProjectStatus;
  actorType: ActorType;
  actorId?: string;
  jobId?: string | null;
  message?: string;
  metadata?: Record<string, unknown>;
  blockers?: string[];
  deploymentId?: string;
  eventType?: string;
}

export async function transitionProject(input: TransitionProjectInput): Promise<Project> {
  const { db } = input;
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(projects)
      .where(eq(projects.id, input.projectId))
      .limit(1)
      .for('update');
    const project = rows[0];
    if (!project) throw new Error(`Project not found: ${input.projectId}`);

    assertTransition(project.status, input.to);

    const brief: Record<string, unknown> = { ...(project.brief ?? {}) };
    let productionUrl = project.productionUrl;

    if (input.to === 'blocked') {
      const blockers = (input.blockers ?? []).filter(Boolean);
      if (blockers.length === 0) {
        throw new Error('Cannot enter blocked without at least one blocker entry');
      }
      brief.blockers = blockers;
    } else {
      delete brief.blockers;
    }

    if (input.to === 'paused') {
      brief.paused_from = project.status;
    } else if (project.status === 'paused') {
      delete brief.paused_from;
    }

    if (input.to === 'deployed') {
      let deployment: Deployment | undefined;
      if (input.deploymentId) {
        deployment = (
          await tx.select().from(deployments).where(eq(deployments.id, input.deploymentId)).limit(1)
        )[0];
      } else {
        deployment = (
          await tx
            .select()
            .from(deployments)
            .where(and(eq(deployments.projectId, project.id), eq(deployments.environment, 'production')))
            .orderBy(desc(deployments.createdAt))
            .limit(1)
        )[0];
      }
      if (
        !deployment ||
        deployment.status !== 'ready' ||
        deployment.environment !== 'production' ||
        !deployment.commitSha ||
        !deployment.deploymentUrl
      ) {
        throw new Error('Cannot enter deployed without a successful production deployment (commit SHA + URL)');
      }
      productionUrl = deployment.deploymentUrl;
    }

    const [updated] = await tx
      .update(projects)
      .set({ status: input.to, brief, productionUrl, updatedAt: new Date() })
      .where(eq(projects.id, project.id))
      .returning();

    await tx.insert(projectEvents).values({
      workspaceId: project.workspaceId,
      projectId: project.id,
      jobId: input.jobId ?? null,
      actorType: input.actorType,
      actorId: input.actorId ?? null,
      eventType: input.eventType ?? `status.${input.to}`,
      fromStatus: project.status,
      toStatus: input.to,
      message: input.message ?? null,
      metadata: input.metadata ?? {},
    });

    return updated;
  });
}

/** Append-only event helper for non-state events (e.g. audit recorded, deployment created). */
export async function recordProjectEvent(
  db: Database,
  input: {
    workspaceId: string;
    projectId: string;
    eventType: string;
    actorType: ActorType;
    actorId?: string | null;
    jobId?: string | null;
    message?: string | null;
    metadata?: Record<string, unknown>;
    fromStatus?: string | null;
    toStatus?: string | null;
  },
): Promise<void> {
  await db.insert(projectEvents).values({
    workspaceId: input.workspaceId,
    projectId: input.projectId,
    jobId: input.jobId ?? null,
    actorType: input.actorType,
    actorId: input.actorId ?? null,
    eventType: input.eventType,
    fromStatus: input.fromStatus ?? null,
    toStatus: input.toStatus ?? null,
    message: input.message ?? null,
    metadata: input.metadata ?? {},
  });
}
