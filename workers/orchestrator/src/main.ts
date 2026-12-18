import { existsSync } from 'node:fs';
import path from 'node:path';
import { databaseFromEnv, runMigrations } from '@asf/db';
import { createLogger, findRepoRoot } from '@asf/shared';
import { createWorkflowContext, runWorkerLoop } from '@asf/workflow';

const log = createLogger({ service: 'asf-orchestrator-worker' });

function loadLocalEnv(): void {
  for (const name of ['.env.local', '.env']) {
    const candidate = path.join(findRepoRoot(), name);
    if (existsSync(candidate)) {
      try {
        process.loadEnvFile(candidate);
      } catch {
        // ignore malformed env file; missing required values fail loudly later
      }
    }
  }
}

async function main(): Promise<void> {
  loadLocalEnv();
  const handle = await databaseFromEnv();
  log.info('worker.db_connected', { kind: handle.kind });
  await runMigrations(handle.db, handle.execRaw);
  const ctx = createWorkflowContext({ db: handle.db, log });
  await runWorkerLoop(ctx, { intervalMs: Number(process.env.WORKER_POLL_INTERVAL_MS ?? 3000) });
}

process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));

main().catch((error: unknown) => {
  log.error('worker.fatal', { error: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
