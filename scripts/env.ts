import { existsSync } from 'node:fs';
import path from 'node:path';
import { findRepoRoot } from '@asf/shared';

/** Loads .env.local then .env without overriding existing process env values. */
export function loadLocalEnv(): void {
  const root = findRepoRoot();
  for (const name of ['.env.local', '.env']) {
    const candidate = path.join(root, name);
    if (!existsSync(candidate)) continue;
    try {
      process.loadEnvFile(candidate);
    } catch {
      // ignore: required values will fail with an explicit message later
    }
  }
}
