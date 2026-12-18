import { eq } from 'drizzle-orm';
import type { Database } from './client';
import { workspaces } from './schema';

export type Workspace = typeof workspaces.$inferSelect;

export const DEFAULT_WORKSPACE_SLUG = 'default';

/** MVP has exactly one workspace. Creates it on first use; idempotent. */
export async function getOrCreateDefaultWorkspace(db: Database): Promise<Workspace> {
  const existing = await db.select().from(workspaces).where(eq(workspaces.slug, DEFAULT_WORKSPACE_SLUG)).limit(1);
  if (existing[0]) return existing[0];
  await db
    .insert(workspaces)
    .values({ name: '默认工作区', slug: DEFAULT_WORKSPACE_SLUG, settings: {} })
    .onConflictDoNothing();
  const again = await db.select().from(workspaces).where(eq(workspaces.slug, DEFAULT_WORKSPACE_SLUG)).limit(1);
  if (!again[0]) throw new Error('Failed to create default workspace');
  return again[0];
}
