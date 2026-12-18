import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import {
  InvalidProjectTransitionError,
  deployments,
  getOrCreateDefaultWorkspace,
  projectEvents,
  projects,
  transitionProject,
} from '@asf/db';
import { makeTestDb, type TestDb } from '../helpers/test-db';

let t: TestDb;
let workspaceId: string;
let projectId: string;

beforeEach(async () => {
  t = await makeTestDb();
  const ws = await getOrCreateDefaultWorkspace(t.db);
  workspaceId = ws.id;
  const [p] = await t.db
    .insert(projects)
    .values({ workspaceId, name: 'State Test', slug: 'state-test', siteType: 'calculator' })
    .returning();
  projectId = p.id;
});

afterEach(async () => {
  await t.close();
});

describe('project state transitions are server-only, audited and invariant-checked', () => {
  it('walks draft → … → preview_ready and records an event for each transition', async () => {
    const steps = [
      'researching',
      'scored',
      'shortlisted',
      'spec_ready',
      'generating',
      'auditing',
      'preview_ready',
      'release_ready',
    ] as const;
    for (const to of steps) {
      const updated = await transitionProject({
        db: t.db,
        projectId,
        to,
        actorType: 'system',
        actorId: 'test',
        message: `→ ${to}`,
      });
      expect(updated.status).toBe(to);
    }
    const events = await t.db
      .select()
      .from(projectEvents)
      .where(eq(projectEvents.projectId, projectId))
      .orderBy(asc(projectEvents.createdAt));
    expect(events).toHaveLength(steps.length);
    expect(events[0].fromStatus).toBe('draft');
    expect(events[0].toStatus).toBe('researching');
    expect(events.at(-1)!.toStatus).toBe('release_ready');
  });

  it('rejects illegal transitions without writing an event', async () => {
    await expect(
      transitionProject({ db: t.db, projectId, to: 'release_ready', actorType: 'admin' }),
    ).rejects.toBeInstanceOf(InvalidProjectTransitionError);
    const events = await t.db.select().from(projectEvents).where(eq(projectEvents.projectId, projectId));
    expect(events).toHaveLength(0);
  });

  it('blocked requires blockers and cannot jump straight to release_ready', async () => {
    for (const to of ['researching', 'scored', 'shortlisted', 'spec_ready', 'generating'] as const) {
      await transitionProject({ db: t.db, projectId, to, actorType: 'worker' });
    }
    await expect(
      transitionProject({ db: t.db, projectId, to: 'blocked', actorType: 'worker', blockers: [] }),
    ).rejects.toThrow(/blocker/i);
    const blocked = await transitionProject({
      db: t.db,
      projectId,
      to: 'blocked',
      actorType: 'worker',
      blockers: ['SEO-014', 'COMPLIANCE:COM-001'],
    });
    expect(blocked.status).toBe('blocked');
    expect((blocked.brief as Record<string, unknown>).blockers).toEqual(['SEO-014', 'COMPLIANCE:COM-001']);
    await expect(
      transitionProject({ db: t.db, projectId, to: 'release_ready', actorType: 'admin' }),
    ).rejects.toBeInstanceOf(InvalidProjectTransitionError);
    const back = await transitionProject({ db: t.db, projectId, to: 'auditing', actorType: 'worker' });
    expect(back.status).toBe('auditing');
    expect((back.brief as Record<string, unknown>).blockers).toBeUndefined();
  });

  it('deployed requires a successful production deployment with commit SHA and URL', async () => {
    for (const to of ['researching', 'scored', 'shortlisted', 'spec_ready', 'generating', 'auditing', 'preview_ready', 'release_ready'] as const) {
      await transitionProject({ db: t.db, projectId, to, actorType: 'system' });
    }
    await expect(
      transitionProject({ db: t.db, projectId, to: 'deployed', actorType: 'admin' }),
    ).rejects.toThrow(/production deployment/i);

    const [dep] = await t.db
      .insert(deployments)
      .values({
        workspaceId,
        projectId,
        provider: 'test-provider',
        environment: 'production',
        status: 'ready',
        commitSha: 'a'.repeat(40),
        deploymentUrl: 'https://example.test',
        initiatedBy: 'test',
      })
      .returning();
    const deployed = await transitionProject({
      db: t.db,
      projectId,
      to: 'deployed',
      actorType: 'admin',
      deploymentId: dep.id,
    });
    expect(deployed.status).toBe('deployed');
    expect(deployed.productionUrl).toBe('https://example.test');
  });

  it('pause stores the previous status so resume can return to it', async () => {
    await transitionProject({ db: t.db, projectId, to: 'researching', actorType: 'system' });
    const paused = await transitionProject({ db: t.db, projectId, to: 'paused', actorType: 'admin', message: 'pause' });
    expect(paused.status).toBe('paused');
    expect((paused.brief as Record<string, unknown>).paused_from).toBe('researching');
    const resumed = await transitionProject({ db: t.db, projectId, to: 'researching', actorType: 'admin' });
    expect(resumed.status).toBe('researching');
    expect((resumed.brief as Record<string, unknown>).paused_from).toBeUndefined();
  });
});
