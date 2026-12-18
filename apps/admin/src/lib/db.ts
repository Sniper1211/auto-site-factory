import { databaseFromEnv, type Database, type DatabaseHandle } from '@asf/db';

declare global {
  var __asfAdminDbHandle: Promise<DatabaseHandle> | undefined;
}

/** Singleton database handle. DATABASE_URL → PostgreSQL; otherwise PGlite dir. */
export async function getAdminDb(): Promise<Database> {
  if (!globalThis.__asfAdminDbHandle) globalThis.__asfAdminDbHandle = databaseFromEnv();
  const handle = await globalThis.__asfAdminDbHandle;
  return handle.db;
}
