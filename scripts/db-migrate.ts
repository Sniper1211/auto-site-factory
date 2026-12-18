import { databaseFromEnv, runMigrations } from '@asf/db';
import { loadLocalEnv } from './env';

loadLocalEnv();

const handle = await databaseFromEnv();
try {
  const result = await runMigrations(handle.db, handle.execRaw);
  console.log(JSON.stringify({ db: handle.kind, applied: result.applied, skipped: result.skipped }, null, 2));
} finally {
  await handle.close();
}
