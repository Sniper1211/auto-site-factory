import { databaseFromEnv, getOrCreateDefaultWorkspace, runMigrations } from '@asf/db';
import { loadLocalEnv } from './env';

loadLocalEnv();

const handle = await databaseFromEnv();
try {
  await runMigrations(handle.db, handle.execRaw);
  const workspace = await getOrCreateDefaultWorkspace(handle.db);
  console.log(JSON.stringify({ ok: true, workspace: { id: workspace.id, slug: workspace.slug, name: workspace.name } }, null, 2));
} finally {
  await handle.close();
}
