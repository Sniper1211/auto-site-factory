import { createPgliteDatabase, createNodeDatabase, runMigrations, type Database, type DatabaseHandle } from '@asf/db';

export interface TestDb {
  handle: DatabaseHandle;
  db: Database;
  close: () => Promise<void>;
}

/** Fresh in-memory PGlite with all SQL migrations applied. */
export async function makeTestDb(): Promise<TestDb> {
  const handle = await createPgliteDatabase();
  await runMigrations(handle.db, handle.execRaw);
  return { handle, db: handle.db, close: handle.close };
}

export { createNodeDatabase };
