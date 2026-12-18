import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { AgentName } from '@asf/contracts';
import { agentRuns, type Database } from '@asf/db';
import { LLMProviderError, type LLMProvider, type TokenUsage } from '@asf/providers';
import { redactString, redactValue, sha256Hex, sleep, stableStringify } from '@asf/shared';
import type { PromptDefinition } from './prompt-registry';
import { SAFETY_PREFIX } from './safety-prefix';

export interface RecordAgentRunInput {
  workspaceId: string;
  projectId?: string | null;
  jobId?: string | null;
  agentName: AgentName;
  promptId: string;
  promptVersion: string;
  modelProvider: string;
  modelName: string;
  inputHash: string;
  output?: unknown;
  outputValid: boolean;
  inputTokens?: number | null;
  outputTokens?: number | null;
  estimatedCost?: string | null;
  durationMs?: number | null;
  status: string;
  error?: string | null;
}

export async function recordAgentRun(db: Database, input: RecordAgentRunInput): Promise<string> {
  const rows = await db
    .insert(agentRuns)
    .values({
      workspaceId: input.workspaceId,
      projectId: input.projectId ?? null,
      jobId: input.jobId ?? null,
      agentName: input.agentName,
      promptId: input.promptId,
      promptVersion: input.promptVersion,
      modelProvider: input.modelProvider,
      modelName: input.modelName,
      inputHash: input.inputHash,
      output: input.output === undefined ? null : redactValue(input.output),
      outputValid: input.outputValid,
      inputTokens: input.inputTokens ?? null,
      outputTokens: input.outputTokens ?? null,
      estimatedCost: input.estimatedCost ?? null,
      durationMs: input.durationMs ?? null,
      status: input.status,
      error: input.error ? redactString(input.error).slice(0, 4000) : null,
    })
    .returning({ id: agentRuns.id });
  return rows[0].id;
}

export class AgentRunError extends Error {
  readonly code: string;
  readonly runIds: string[];
  constructor(message: string, code: string, runIds: string[]) {
    super(message);
    this.name = 'AgentRunError';
    this.code = code;
    this.runIds = runIds;
  }
}

export interface StructuredAgentOptions<T> {
  db: Database;
  llm: LLMProvider;
  workspaceId: string;
  projectId?: string | null;
  jobId?: string | null;
  agentName: AgentName;
  prompt: PromptDefinition;
  schema: z.ZodType<T>;
  context: Record<string, unknown>;
  maxRetries?: number;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface StructuredAgentResult<T> {
  output: T;
  runId: string;
  attempts: number;
}

/**
 * Single gateway for every structured agent call:
 *  - prepends the mandatory safety prefix as system prompt
 *  - validates the object with Zod
 *  - retries invalid JSON / schema failures up to 2 times
 *  - persists one agent_runs row per attempt (provider, model, prompt version,
 *    input hash, token usage, cost, duration, validation outcome)
 */
export async function runStructuredAgent<T>(
  options: StructuredAgentOptions<T>,
): Promise<StructuredAgentResult<T>> {
  const { db, llm } = options;
  const maxRetries = options.maxRetries ?? 2;
  const inputHash = await sha256Hex(stableStringify(options.context));
  const basePrompt = [
    options.prompt.body.trim(),
    '',
    'INPUT_JSON:',
    JSON.stringify(options.context),
    '',
    '只输出一个符合 schema 的 JSON 对象，不要 Markdown 代码块或额外文字。',
  ].join('\n');

  let validationMessages: string[] = [];
  const runIds: string[] = [];

  for (let attempt = 1; attempt <= maxRetries + 1; attempt += 1) {
    const startedAt = Date.now();
    const attemptPrompt =
      attempt === 1
        ? basePrompt
        : `${basePrompt}\n\n上一次输出未通过 schema 校验，请修正这些错误并重新输出 JSON：\n${validationMessages.join('\n')}`;

    try {
      const result = await llm.generateObject<unknown>({
        model: llm.defaultModel,
        system: SAFETY_PREFIX,
        prompt: attemptPrompt,
        schema: options.schema,
        temperature: options.temperature ?? 0.2,
        maxOutputTokens: options.maxOutputTokens ?? 2400,
        timeoutMs: 90_000,
        metadata: {
          projectId: options.projectId ?? 'none',
          jobId: options.jobId ?? 'none',
          agentName: options.agentName,
        },
        context: options.context,
      });
      const validated = options.schema.safeParse(result.object);
      if (validated.success) {
        const runId = await recordAgentRun(db, {
          workspaceId: options.workspaceId,
          projectId: options.projectId,
          jobId: options.jobId,
          agentName: options.agentName,
          promptId: options.prompt.promptId,
          promptVersion: options.prompt.version,
          modelProvider: llm.name,
          modelName: llm.defaultModel,
          inputHash,
          output: validated.data,
          outputValid: true,
          ...usageFields(result.usage),
          durationMs: Date.now() - startedAt,
          status: 'validated',
        });
        return { output: validated.data, runId, attempts: attempt };
      }
      validationMessages = validated.error.issues
        .slice(0, 10)
        .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`);
      const runId = await recordAgentRun(db, {
        workspaceId: options.workspaceId,
        projectId: options.projectId,
        jobId: options.jobId,
        agentName: options.agentName,
        promptId: options.prompt.promptId,
        promptVersion: options.prompt.version,
        modelProvider: llm.name,
        modelName: llm.defaultModel,
        inputHash,
        output: {
          issues: validationMessages,
          preview: redactString(JSON.stringify(result.object)).slice(0, 2000),
        },
        outputValid: false,
        ...usageFields(result.usage),
        durationMs: Date.now() - startedAt,
        status: 'invalid_output',
        error: `Schema validation failed: ${validationMessages.join('; ')}`,
      });
      runIds.push(runId);
      if (attempt === maxRetries + 1) {
        throw new AgentRunError(
          `Agent ${options.agentName} output failed schema validation after ${attempt} attempts: ${validationMessages.join('; ')}`,
          'VALIDATION_FAILED',
          runIds,
        );
      }
    } catch (error) {
      if (error instanceof AgentRunError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      const runId = await recordAgentRun(db, {
        workspaceId: options.workspaceId,
        projectId: options.projectId,
        jobId: options.jobId,
        agentName: options.agentName,
        promptId: options.prompt.promptId,
        promptVersion: options.prompt.version,
        modelProvider: llm.name,
        modelName: llm.defaultModel,
        inputHash,
        outputValid: false,
        durationMs: Date.now() - startedAt,
        status: 'provider_error',
        error: message,
      });
      runIds.push(runId);
      const retryable = error instanceof LLMProviderError && error.retryable;
      if (!retryable || attempt > maxRetries) {
        throw new AgentRunError(`Agent ${options.agentName} provider error: ${message}`, 'PROVIDER_ERROR', runIds);
      }
      if (error instanceof LLMProviderError && error.retryAfterSeconds) {
        await sleep(Math.min(error.retryAfterSeconds, 30) * 1000);
      }
    }
  }
  throw new AgentRunError(`Agent ${options.agentName} failed`, 'UNKNOWN', runIds);
}

function usageFields(usage?: TokenUsage): {
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedCost: string | null;
} {
  return {
    inputTokens: usage?.inputTokens ?? null,
    outputTokens: usage?.outputTokens ?? null,
    estimatedCost: usage?.estimatedCostUsd !== undefined ? usage.estimatedCostUsd.toFixed(6) : null,
  };
}

export function newRunId(): string {
  return randomUUID();
}
