import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { getOrCreateDefaultWorkspace, projects, workspaces } from '@asf/db';
import { makeTestDb, type TestDb } from '../helpers/test-db';

let t: TestDb;

beforeEach(async () => {
  t = await makeTestDb();
});

afterEach(async () => {
  await t.close();
});

describe('Row Level Security and GRANT defaults (PRD §8.4)', () => {
  const tables = [
    'workspaces',
    'projects',
    'keywords',
    'opportunities',
    'domains',
    'pages',
    'evidences',
    'jobs',
    'agent_runs',
    'audits',
    'deployments',
    'metrics',
    'project_events',
    'api_idempotency',
    'page_versions',
  ];

  it('enables RLS on all 15 business tables', async () => {
    const result = await t.db.execute(sql`
      select c.relname, c.relrowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
    `);
    const byName = new Map((result.rows as Array<Record<string, unknown>>).map((r) => [String(r.relname), r]));
    for (const table of tables) {
      expect(byName.get(table)?.relrowsecurity, `${table} RLS`).toBe(true);
    }
  });

  it('revokes anon/authenticated privileges and grants service_role', async () => {
    const result = await t.db.execute(sql`
      select
        has_table_privilege('anon', 'public.projects', 'SELECT') as anon_select,
        has_table_privilege('anon', 'public.projects', 'INSERT') as anon_insert,
        has_table_privilege('authenticated', 'public.projects', 'SELECT') as auth_select,
        has_table_privilege('service_role', 'public.projects', 'SELECT') as service_select
    `);
    const row = result.rows[0] as Record<string, unknown>;
    expect(row.anon_select).toBe(false);
    expect(row.anon_insert).toBe(false);
    expect(row.auth_select).toBe(false);
    expect(row.service_select).toBe(true);
  });

  it('creates no permissive policies (default deny)', async () => {
    const result = await t.db.execute(sql`select count(*)::int as n from pg_policies where schemaname = 'public'`);
    expect(Number((result.rows[0] as Record<string, unknown>).n)).toBe(0);
  });

  it('blocks an actual SELECT after SET ROLE anon', async () => {
    await t.db.execute(sql.raw('set role anon'));
    try {
      await expect(t.db.execute(sql`select count(*) from projects`)).rejects.toThrow();
    } finally {
      await t.db.execute(sql.raw('reset role'));
    }
  });

  it('workspace-scoped queries never return another workspace’s projects', async () => {
    const ws1 = await getOrCreateDefaultWorkspace(t.db);
    const [ws2] = await t.db.insert(workspaces).values({ name: 'Other', slug: 'other' }).returning();
    await t.db.insert(projects).values([
      { workspaceId: ws1.id, name: 'A', slug: 'a', siteType: 'tool' },
      { workspaceId: ws2.id, name: 'B', slug: 'b', siteType: 'tool' },
    ]);
    const forWs1 = await t.db.select().from(projects).where(eq(projects.workspaceId, ws1.id));
    expect(forWs1.map((p) => p.slug)).toEqual(['a']);
    const attempted = await t.db
      .select()
      .from(projects)
      .where(and(eq(projects.workspaceId, ws1.id), eq(projects.slug, 'b')));
    expect(attempted).toHaveLength(0);
  });
});
