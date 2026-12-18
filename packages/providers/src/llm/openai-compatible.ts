import { LLMProviderError, type GenerateObjectInput, type LLMProvider } from './types';

export interface OpenAICompatibleOptions {
  name?: string;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  fetchImpl?: typeof fetch;
  inputCostPerMTok?: number;
  outputCostPerMTok?: number;
}

interface ChatCompletionResponse {
  id?: string;
  choices?: Array<{ message?: { content?: string | null } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/**
 * Generic OpenAI-compatible /chat/completions adapter. This is the only place
 * vendor SDKs may be reached; business modules depend on LLMProvider only.
 * API keys are read from env by the factory and never logged or persisted.
 */
export class OpenAICompatibleProvider implements LLMProvider {
  name: string;
  defaultModel: string;
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly inputCostPerMTok: number;
  private readonly outputCostPerMTok: number;

  constructor(options: OpenAICompatibleOptions) {
    this.name = options.name ?? 'openai-compatible';
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.apiKey = options.apiKey;
    this.defaultModel = options.defaultModel;
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
    this.inputCostPerMTok = options.inputCostPerMTok ?? 0;
    this.outputCostPerMTok = options.outputCostPerMTok ?? 0;
  }

  async generateObject<T>(input: GenerateObjectInput): Promise<{ object: T; usage?: { inputTokens: number; outputTokens: number; estimatedCostUsd?: number }; requestId?: string }> {
    const body = {
      model: input.model || this.defaultModel,
      messages: [
        { role: 'system', content: input.system },
        { role: 'user', content: input.prompt },
      ],
      temperature: input.temperature ?? 0.2,
      max_tokens: input.maxOutputTokens ?? 2400,
      response_format: { type: 'json_object' },
    };

    let lastError: LLMProviderError | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 90_000);
      try {
        const res = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (res.status === 429 || res.status >= 500) {
          const retryAfter = Number(res.headers.get('retry-after')) || undefined;
          lastError = new LLMProviderError(`HTTP_${res.status}`, `LLM provider returned ${res.status}`, {
            status: res.status,
            retryAfterSeconds: retryAfter,
            retryable: true,
          });
          if (attempt === 0) continue;
          throw lastError;
        }
        if (!res.ok) {
          throw new LLMProviderError(`HTTP_${res.status}`, `LLM provider rejected request (${res.status})`, {
            status: res.status,
            retryable: false,
          });
        }
        const json = (await res.json()) as ChatCompletionResponse;
        const content = json.choices?.[0]?.message?.content;
        if (typeof content !== 'string' || !content.trim()) {
          lastError = new LLMProviderError('EMPTY_RESPONSE', 'Model returned empty content', { retryable: true });
          if (attempt === 0) continue;
          throw lastError;
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(content);
        } catch {
          lastError = new LLMProviderError('INVALID_JSON', 'Model returned invalid JSON', { retryable: true });
          if (attempt === 0) continue;
          throw lastError;
        }
        const inputTokens = json.usage?.prompt_tokens ?? 0;
        const outputTokens = json.usage?.completion_tokens ?? 0;
        const estimatedCostUsd =
          (inputTokens / 1_000_000) * this.inputCostPerMTok + (outputTokens / 1_000_000) * this.outputCostPerMTok;
        return {
          object: parsed as T,
          usage: { inputTokens, outputTokens, estimatedCostUsd: Number(estimatedCostUsd.toFixed(6)) },
          requestId: json.id,
        };
      } catch (error) {
        if (error instanceof LLMProviderError) {
          if (!error.retryable || attempt === 1) throw error;
          lastError = error;
        } else {
          const message = error instanceof Error ? error.message : String(error);
          lastError = new LLMProviderError('NETWORK_ERROR', message, { retryable: true });
          if (attempt === 1) throw lastError;
        }
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError ?? new LLMProviderError('UNKNOWN', 'LLM request failed', { retryable: false });
  }
}
