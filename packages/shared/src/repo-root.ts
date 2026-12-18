import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Locate the monorepo root by walking up until a package.json with name
 * "auto-site-factory" is found. Works both from tsx source files and from
 * Next.js server bundles (which may start with cwd = apps/admin).
 */
export function findRepoRoot(start?: string): string {
  const candidates: string[] = [];
  if (start) candidates.push(start);
  candidates.push(process.cwd());
  try {
    candidates.push(path.dirname(fileURLToPath(import.meta.url)));
  } catch {
    // ignore
  }
  for (const candidate of candidates) {
    let dir = path.resolve(candidate);
    for (let i = 0; i < 12; i += 1) {
      const pkg = path.join(dir, 'package.json');
      if (existsSync(pkg)) {
        try {
          const parsed = JSON.parse(readFileSync(pkg, 'utf8')) as { name?: string };
          if (parsed.name === 'auto-site-factory') return dir;
        } catch {
          // continue walking
        }
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  throw new Error('Unable to locate auto-site-factory repo root');
}

export function repoPath(...parts: string[]): string {
  return path.join(findRepoRoot(), ...parts);
}
