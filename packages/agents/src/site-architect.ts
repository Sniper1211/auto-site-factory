import { SiteSpecSchema, type SiteSpec } from '@asf/contracts';
import type { Database } from '@asf/db';
import type { LLMProvider } from '@asf/providers';
import { buildPercentageCalculatorSpec } from '@asf/site-kits';
import { sha256Hex, stableStringify } from '@asf/shared';
import { getPrompt } from './prompt-registry';
import { recordAgentRun, runStructuredAgent } from './runner';

export interface SiteArchitectAgentOptions {
  db: Database;
  llm: LLMProvider;
  workspaceId: string;
  projectId?: string | null;
  jobId?: string | null;
  projectSlug: string;
  siteName?: string;
  primaryKeyword: string;
  locale?: string;
  countries?: string[];
  operatorName: string;
  contactUrl: string;
  contactEmail?: string;
  baseUrl?: string;
  riskProfile?: 'low' | 'medium' | 'high' | 'critical';
}

/**
 * The mock path uses the controlled percentage-calculator blueprint (the only
 * template kit in MVP) and records an agent_run with provider=internal so the
 * provenance is explicit. With a real LLM provider the architect prompt is run
 * and its output must satisfy SiteSpecSchema.
 */
export async function runSiteArchitectAgent(
  options: SiteArchitectAgentOptions,
): Promise<{ output: SiteSpec; runId: string; attempts: number }> {
  const prompt = await getPrompt('site-architect');
  const context: Record<string, unknown> = {
    projectSlug: options.projectSlug,
    siteName: options.siteName,
    primaryKeyword: options.primaryKeyword,
    locale: options.locale ?? 'en',
    targetCountries: options.countries ?? ['US'],
    operatorName: options.operatorName,
    contactUrl: options.contactUrl,
    contactEmail: options.contactEmail ?? '',
    baseUrl: options.baseUrl ?? 'http://127.0.0.1:4321',
    riskProfile: options.riskProfile ?? 'low',
    templateKit: ['percentage-calculator'],
  };

  if (options.llm.name !== 'mock') {
    return runStructuredAgent({
      db: options.db,
      llm: options.llm,
      workspaceId: options.workspaceId,
      projectId: options.projectId ?? null,
      jobId: options.jobId ?? null,
      agentName: 'site-architect',
      prompt,
      schema: SiteSpecSchema,
      context,
      maxOutputTokens: 8000,
    });
  }

  const startedAt = Date.now();
  const spec = buildPercentageCalculatorSpec({
    projectSlug: options.projectSlug,
    siteName: options.siteName,
    primaryKeyword: options.primaryKeyword,
    locale: options.locale ?? 'en',
    targetCountries: options.countries ?? ['US'],
    operatorName: options.operatorName,
    contactUrl: options.contactUrl,
    contactEmail: options.contactEmail,
    baseUrl: options.baseUrl,
  });
  const inputHash = await sha256Hex(stableStringify(context));
  const runId = await recordAgentRun(options.db, {
    workspaceId: options.workspaceId,
    projectId: options.projectId ?? null,
    jobId: options.jobId ?? null,
    agentName: 'site-architect',
    promptId: prompt.promptId,
    promptVersion: prompt.version,
    modelProvider: 'internal-blueprint',
    modelName: 'percentage-calculator@1.0.0',
    inputHash,
    output: spec,
    outputValid: true,
    durationMs: Date.now() - startedAt,
    status: 'validated',
  });
  return { output: spec, runId, attempts: 1 };
}
