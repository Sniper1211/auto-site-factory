import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import type { Database } from './client';

export type RawExec = (sqlText: string) => Promise<unknown>;

export function defaultMigrationsDir(): string {
  return path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
}

function checksum(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/**
 * Applies pending *.sql migrations in lexical order and records them in
 * schema_migrations. Safe to call repeatedly: already-applied files are skipped
 * (but a changed checksum for an applied file is an error).
 */
export async function runMigrations(
  db: Database,
  execRaw: RawExec,
  migrationsDir: string = defaultMigrationsDir(),
): Promise<{ applied: string[]; skipped: string[] }> {
  await execRaw(`
    create table if not exists schema_migrations (
      id text primary key,
      checksum text not null,
      applied_at timestamptz not null default now()
    );
  `);

  const files = (await readdir(migrationsDir))
    .filter((name) => /^\d+.*\.sql$/.test(name) && !name.endsWith('.down.sql'))
    .sort();

  const appliedRows = (await db.execute(sql`select id, checksum from schema_migrations`)).rows as Array<{
    id: string;
    checksum: string;
  }>;
  const applied = new Map(appliedRows.map((r) => [r.id, r.checksum]));

  const newlyApplied: string[] = [];
  const skipped: string[] = [];
  for (const file of files) {
    const text = await readFile(path.join(migrationsDir, file), 'utf8');
    const hash = checksum(text);
    const existing = applied.get(file);
    if (existing) {
      if (existing !== hash) {
        throw new Error(`Migration ${file} changed after being applied (checksum mismatch)`);
      }
      skipped.push(file);
      continue;
    }
    await execRaw(text);
    await db.execute(sql`insert into schema_migrations (id, checksum) values (${file}, ${hash})`);
    newlyApplied.push(file);
  }
  return { applied: newlyApplied, skipped };
}

export async function pgliteExecRaw(client: { exec: (text: string) => Promise<unknown> }): Promise<RawExec> {
  return async (text: string) => client.exec(text);
}

export function pgExecRaw(pool: { query: (text: string) => Promise<unknown> }): RawExec {
  return async (text: string) => pool.query(text);
}
