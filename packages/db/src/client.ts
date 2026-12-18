import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as pgliteDrizzle } from 'drizzle-orm/pglite';
import { drizzle as nodePgDrizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { findRepoRoot } from '@asf/shared';
import * as schema from './schema';

export type Database = NodePgDatabase<typeof schema>;

export interface DatabaseHandle {
  db: Database;
  close: () => Promise<void>;
  kind: 'postgres' | 'pglite';
  /** Runs multi-statement SQL (used by the migration runner). */
  execRaw: (text: string) => Promise<unknown>;
}

export function createNodeDatabase(connectionString: string): DatabaseHandle & { pool: Pool } {
  const pool = new Pool({ connectionString, max: Number(process.env.DB_POOL_MAX ?? 5) });
  const db = nodePgDrizzle(pool, { schema }) as Database;
  return {
    db,
    pool,
    kind: 'postgres',
    execRaw: async (text: string) => {
      await pool.query(text);
    },
    close: async () => {
      await pool.end();
    },
  };
}

export async function createPgliteDatabase(dataDir?: string): Promise<DatabaseHandle & { client: PGlite }> {
  const client = dataDir ? new PGlite(dataDir) : new PGlite();
  await client.waitReady;
  const db = pgliteDrizzle(client, { schema }) as unknown as Database;
  return {
    db,
    client,
    kind: 'pglite',
    execRaw: async (text: string) => {
      await client.exec(text);
    },
    close: async () => {
      await client.close();
    },
  };
}

/**
 * Runtime database selector: DATABASE_URL => PostgreSQL; otherwise an embedded
 * PGlite directory (default .data/pglite). Used by scripts and local dev.
 */
export async function databaseFromEnv(): Promise<DatabaseHandle> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const handle = createNodeDatabase(url);
    return { db: handle.db, kind: handle.kind, execRaw: handle.execRaw, close: handle.close };
  }
  const configuredDir = process.env.PGLITE_DATA_DIR;
  const dir = configuredDir
    ? path.resolve(findRepoRoot(), configuredDir)
    : path.join(findRepoRoot(), '.data', 'pglite');
  return createPgliteDatabase(dir);
}
