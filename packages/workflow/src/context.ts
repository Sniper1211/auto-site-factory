import os from 'node:os';
import type { Database } from '@asf/db';
import { createLLMProviderFromEnv, type LLMProvider } from '@asf/providers';
import { createLogger, findRepoRoot, type Logger } from '@asf/shared';

export interface WorkflowContext {
  db: Database;
  llm: LLMProvider;
  repoRoot: string;
  siteBaseUrl: string;
  workerId: string;
  log: Logger;
}

export function defaultSiteBaseUrl(): string {
  return (process.env.ASF_SITE_BASE_URL ?? 'http://127.0.0.1:4321').replace(/\/+$/, '');
}

export function createWorkflowContext(input: {
  db: Database;
  llm?: LLMProvider;
  repoRoot?: string;
  siteBaseUrl?: string;
  workerId?: string;
  log?: Logger;
}): WorkflowContext {
  const provider = input.llm ?? createLLMProviderFromEnv().provider;
  const workerId = input.workerId ?? `worker-${os.hostname()}-${process.pid}`;
  return {
    db: input.db,
    llm: provider,
    repoRoot: input.repoRoot ?? findRepoRoot(),
    siteBaseUrl: (input.siteBaseUrl ?? defaultSiteBaseUrl()).replace(/\/+$/, ''),
    workerId,
    log: input.log ?? createLogger({ service: 'asf-worker', workerId }),
  };
}
