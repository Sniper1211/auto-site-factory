import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { findRepoRoot } from '@asf/shared';

export interface PromptDefinition {
  promptId: string;
  version: string;
  createdAt: string;
  checksum: string;
  body: string;
  file: string;
}

const cache = new Map<string, PromptDefinition[]>();

function parseFrontMatter(text: string): { meta: Record<string, string>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);
  if (!match) throw new Error('Prompt file missing front matter');
  const meta: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx > 0) meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return { meta, body: match[2].trim() + '\n' };
}

export function comparePromptVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return a.localeCompare(b);
}

export async function loadPromptRegistry(root?: string): Promise<PromptDefinition[]> {
  const repoRoot = root ?? findRepoRoot();
  const cached = cache.get(repoRoot);
  if (cached) return cached;

  const promptsDir = path.join(repoRoot, 'prompts');
  const out: PromptDefinition[] = [];
  for (const dir of await readdir(promptsDir, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const files = await readdir(path.join(promptsDir, dir.name));
    for (const file of files.filter((f) => f.endsWith('.md'))) {
      const full = path.join(promptsDir, dir.name, file);
      const text = await readFile(full, 'utf8');
      const { meta, body } = parseFrontMatter(text);
      const promptId = meta.prompt_id;
      const version = meta.version;
      if (!promptId || !version) throw new Error(`Prompt ${full} missing prompt_id/version`);
      out.push({
        promptId,
        version,
        createdAt: meta.created_at ?? '',
        checksum: createHash('sha256').update(body).digest('hex'),
        body,
        file: full,
      });
    }
  }
  out.sort((a, b) => a.promptId.localeCompare(b.promptId) || comparePromptVersions(a.version, b.version));
  cache.set(repoRoot, out);
  return out;
}

export async function getPrompt(promptId: string, version?: string): Promise<PromptDefinition> {
  const all = (await loadPromptRegistry()).filter((p) => p.promptId === promptId);
  if (all.length === 0) throw new Error(`Prompt not found: ${promptId}`);
  if (version) {
    const exact = all.find((p) => p.version === version);
    if (!exact) throw new Error(`Prompt version not found: ${promptId}@${version}`);
    return exact;
  }
  return all.sort((a, b) => comparePromptVersions(b.version, a.version))[0];
}

/** Prompt files are immutable: adding a change means adding a new version file. */
export function clearPromptRegistryCache(): void {
  cache.clear();
}
