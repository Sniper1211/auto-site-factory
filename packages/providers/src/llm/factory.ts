import { MockLLMProvider } from './mock';
import { OpenAICompatibleProvider } from './openai-compatible';
import type { LLMProvider } from './types';

export interface LLMProviderSelection {
  provider: LLMProvider;
  configured: boolean;
  reason: string;
}

/**
 * The only module that reads model provider env vars. If no key is configured
 * the deterministic mock is used and labelled as such everywhere (agent_runs
 * model_provider = "mock"). We never pretend a real model produced its output.
 */
export function createLLMProviderFromEnv(): LLMProviderSelection {
  const provider = (process.env.LLM_PROVIDER ?? '').toLowerCase();
  const apiKey = process.env.LLM_API_KEY ?? '';
  const model = process.env.LLM_DEFAULT_MODEL ?? 'mock-deterministic-v1';
  const baseUrl = process.env.LLM_BASE_URL ?? 'https://api.openai.com/v1';

  const realSelected = provider !== '' && provider !== 'mock';
  if (!realSelected) {
    return {
      provider: new MockLLMProvider(),
      configured: false,
      reason: 'LLM_PROVIDER is mock/unset — using deterministic MockLLMProvider (no external calls)',
    };
  }
  if (!apiKey) {
    return {
      provider: new MockLLMProvider(),
      configured: false,
      reason: `LLM_PROVIDER=${provider} but LLM_API_KEY is missing — falling back to mock`,
    };
  }
  return {
    provider: new OpenAICompatibleProvider({
      name: provider,
      baseUrl,
      apiKey,
      defaultModel: model,
      inputCostPerMTok: Number(process.env.LLM_INPUT_COST_PER_MTOK ?? 0),
      outputCostPerMTok: Number(process.env.LLM_OUTPUT_COST_PER_MTOK ?? 0),
    }),
    configured: true,
    reason: `LLM_PROVIDER=${provider} configured`,
  };
}
