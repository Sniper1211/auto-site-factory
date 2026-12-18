import { KeywordResearchOutputSchema, type KeywordResearchOutput } from '@asf/contracts';
import type { Database } from '@asf/db';
import type { LLMProvider } from '@asf/providers';
import { getPrompt } from './prompt-registry';
import { runStructuredAgent } from './runner';

export interface KeywordResearchAgentOptions {
  db: Database;
  llm: LLMProvider;
  workspaceId: string;
  projectId?: string | null;
  jobId?: string | null;
  seeds: string[];
  locale: string;
  country: string;
  maxSuggestions: number;
  existingProjects?: string[];
}

export async function runKeywordResearchAgent(
  options: KeywordResearchAgentOptions,
): Promise<{ output: KeywordResearchOutput; runId: string; attempts: number }> {
  const prompt = await getPrompt('keyword-research');
  return runStructuredAgent({
    db: options.db,
    llm: options.llm,
    workspaceId: options.workspaceId,
    projectId: options.projectId ?? null,
    jobId: options.jobId ?? null,
    agentName: 'keyword-research',
    prompt,
    schema: KeywordResearchOutputSchema,
    context: {
      seeds: options.seeds,
      locale: options.locale,
      country: options.country,
      maxSuggestions: options.maxSuggestions,
      existing_projects: options.existingProjects ?? [],
    },
  });
}
