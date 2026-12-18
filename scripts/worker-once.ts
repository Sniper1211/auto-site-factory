import { databaseFromEnv, runMigrations } from '@asf/db';
import { createWorkflowContext, drainWorker } from '@asf/workflow';
import { loadLocalEnv } from './env';

loadLocalEnv();

const handle = await databaseFromEnv();
try {
  await runMigrations(handle.db, handle.execRaw);
  const ctx = createWorkflowContext({ db: handle.db });
  const results = await drainWorker(ctx);
  console.log(JSON.stringify({ executed: results.length, results }, null, 2));
  if (results.some((r) => r.status === 'failed')) process.exitCode = 1;
} finally {
  await handle.close();
}
