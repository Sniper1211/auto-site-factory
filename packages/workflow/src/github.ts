import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export interface OpenReleasePullRequestInput {
  token: string;
  repository: string; // owner/name
  baseBranch: string;
  branchName: string;
  title: string;
  body: string;
  siteDir: string;
  siteRelPath: string; // e.g. sites/percentage-calculator
}

const EXCLUDED_DIRS = new Set(['node_modules', 'dist', '.astro', 'test-results', 'playwright-report', '.git']);

async function walk(dir: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const out: string[] = [];
  for (const entry of entries) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await walk(path.join(dir, entry.name), rel)));
    else out.push(rel);
  }
  return out.sort();
}

/**
 * Creates a release PR containing the generated site directory using the
 * GitHub Git Data API (tree -> commit -> branch -> pull request). The branch is
 * NOT merged automatically: an admin merges the PR after CI/Vercel Preview.
 */
export async function openReleasePullRequest(
  input: OpenReleasePullRequestInput,
  fetchImpl: typeof fetch = fetch,
): Promise<{ prUrl: string; branch: string; commitSha: string }> {
  const api = 'https://api.github.com';
  const gh = async (method: string, relPath: string, body?: unknown): Promise<any> => {
    const res = await fetchImpl(`${api}${relPath}`, {
      method,
      headers: {
        authorization: `Bearer ${input.token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'auto-site-factory',
        'content-type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      const error = new Error(`GitHub API ${method} ${relPath} → ${res.status}: ${text.slice(0, 500)}`) as Error & { status?: number };
      error.status = res.status;
      throw error;
    }
    return res.json();
  };

  const repo = `/repos/${input.repository}`;
  const baseRef = (await gh('GET', `${repo}/git/ref/heads/${encodeURIComponent(input.baseBranch)}`)) as {
    object: { sha: string };
  };
  const baseCommit = (await gh('GET', `${repo}/git/commits/${baseRef.object.sha}`)) as { tree: { sha: string } };

  const files = await walk(input.siteDir);
  const tree: Array<{ path: string; mode: string; type: string; content: string }> = [];
  for (const rel of files) {
    const buf = await readFile(path.join(input.siteDir, rel));
    // The generated site is text-only (astro, css, ts, svg, csv). Guard anyway.
    if (buf.includes(0)) continue;
    tree.push({
      path: `${input.siteRelPath}/${rel}`,
      mode: '100644',
      type: 'blob',
      content: buf.toString('utf8'),
    });
  }
  if (tree.length === 0) throw new Error('No files to release');

  const newTree = (await gh('POST', `${repo}/git/trees`, {
    base_tree: baseCommit.tree.sha,
    tree,
  })) as { sha: string };
  const newCommit = (await gh('POST', `${repo}/git/commits`, {
    message: input.title,
    tree: newTree.sha,
    parents: [baseRef.object.sha],
  })) as { sha: string };

  try {
    await gh('GET', `${repo}/git/ref/heads/${encodeURIComponent(input.branchName)}`);
    await gh('PATCH', `${repo}/git/refs/heads/${encodeURIComponent(input.branchName)}`, {
      sha: newCommit.sha,
      force: true,
    });
  } catch {
    await gh('POST', `${repo}/git/refs`, {
      ref: `refs/heads/${input.branchName}`,
      sha: newCommit.sha,
    });
  }

  const pr = (await gh('POST', `${repo}/pulls`, {
    title: input.title,
    body: input.body,
    head: input.branchName,
    base: input.baseBranch,
  })) as { html_url: string };

  return { prUrl: pr.html_url, branch: input.branchName, commitSha: newCommit.sha };
}
