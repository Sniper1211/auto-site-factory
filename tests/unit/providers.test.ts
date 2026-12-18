import { describe, expect, it } from 'vitest';
import { OpportunityScoreOutputSchema } from '@asf/contracts';
import {
  LLMProviderError,
  MockLLMProvider,
  OpenAICompatibleProvider,
  createLLMProviderFromEnv,
} from '@asf/providers';

const metadata = { projectId: 'p1', jobId: 'j1', agentName: 'opportunity-scoring' };

describe('MockLLMProvider — deterministic and explicit', () => {
  const context = {
    keyword: 'percentage calculator',
    volume: 14800,
    difficulty: 24,
    cpc: 0.85,
    intent: 'transactional',
    site_type: 'calculator',
    business_model: ['display_ads'],
    differentiation_notes: 'Three-mode calculator with shown formulas and worked examples.',
  };

  it('returns a schema-valid shortlist result for complete inputs', async () => {
    const provider = new MockLLMProvider();
    const result = await provider.generateObject<unknown>({
      model: provider.defaultModel,
      system: 'sys',
      prompt: 'p',
      schema: {},
      metadata,
      context,
    });
    const parsed = OpportunityScoreOutputSchema.parse(result.object);
    expect(parsed.decision).toBe('shortlist');
    expect(parsed.score).toBe(75.6);
    expect(parsed.missing_data).toEqual([]);
  });

  it('returns insufficient_data when metrics are missing (never fabricates volume)', async () => {
    const provider = new MockLLMProvider();
    const result = await provider.generateObject<unknown>({
      model: provider.defaultModel,
      system: 'sys',
      prompt: 'p',
      schema: {},
      metadata,
      context: { ...context, volume: null, difficulty: null, business_model: [] },
    });
    const parsed = OpportunityScoreOutputSchema.parse(result.object);
    expect(parsed.decision).toBe('insufficient_data');
    expect(parsed.missing_data).toEqual(
      expect.arrayContaining(['monthly_search_volume', 'competition_difficulty', 'monetization_path']),
    );
  });

  it('holds a high score when a needs_review risk flag exists', async () => {
    const provider = new MockLLMProvider();
    const result = await provider.generateObject<unknown>({
      model: provider.defaultModel,
      system: 'sys',
      prompt: 'p',
      schema: {},
      metadata,
      context: { ...context, risk_flags: ['needs_review:regulated_category'] },
    });
    expect(OpportunityScoreOutputSchema.parse(result.object).decision).toBe('hold');
  });

  it('keyword research never invents search volumes', async () => {
    const provider = new MockLLMProvider();
    const result = await provider.generateObject<{ keywords: Array<{ volume: unknown }> }>({
      model: provider.defaultModel,
      system: 'sys',
      prompt: 'p',
      schema: {},
      metadata: { ...metadata, agentName: 'keyword-research' },
      context: { seeds: ['percentage calculator'], locale: 'en-US', country: 'US', maxSuggestions: 10 },
    });
    expect(result.object.keywords.length).toBeGreaterThan(0);
    expect(result.object.keywords.every((k) => k.volume === null)).toBe(true);
  });

  it('rejects unsupported agents rather than improvising', async () => {
    const provider = new MockLLMProvider();
    await expect(
      provider.generateObject({
        model: provider.defaultModel,
        system: 'sys',
        prompt: 'p',
        schema: {},
        metadata: { ...metadata, agentName: 'site-builder' },
      }),
    ).rejects.toBeInstanceOf(LLMProviderError);
  });
});

describe('OpenAICompatibleProvider', () => {
  const okResponse = (content: string) => ({
    ok: true,
    status: 200,
    headers: new Headers(),
    json: async () => ({ id: 'req_123', choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }),
  }) as unknown as Response;

  it('sends system + prompt, parses JSON and reports usage/cost', async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const provider = new OpenAICompatibleProvider({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'test-key',
      defaultModel: 'test-model',
      inputCostPerMTok: 1,
      outputCostPerMTok: 2,
      fetchImpl: (async (url: string, init: RequestInit) => {
        seen = { url: String(url), init };
        return okResponse('{"answer":42}');
      }) as typeof fetch,
    });
    const result = await provider.generateObject<{ answer: number }>({
      model: 'test-model',
      system: 'SYS',
      prompt: 'PROMPT',
      schema: {},
      metadata,
    });
    expect(result.object.answer).toBe(42);
    expect(seen!.url).toBe('https://api.example.com/v1/chat/completions');
    expect((seen!.init.headers as Record<string, string>).authorization).toBe('Bearer test-key');
    expect(JSON.parse(String(seen!.init.body)).messages[0]).toEqual({ role: 'system', content: 'SYS' });
    expect(result.usage).toMatchObject({ inputTokens: 10, outputTokens: 5 });
    expect(result.usage?.estimatedCostUsd).toBeCloseTo(0.00002, 8);
    expect(result.requestId).toBe('req_123');
  });

  it('retries a 429 once and succeeds', async () => {
    let calls = 0;
    const provider = new OpenAICompatibleProvider({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'k',
      defaultModel: 'm',
      fetchImpl: (async () => {
        calls += 1;
        if (calls === 1) {
          return { ok: false, status: 429, headers: new Headers({ 'retry-after': '1' }), text: async () => '' } as unknown as Response;
        }
        return okResponse('{"ok":true}');
      }) as typeof fetch,
    });
    const result = await provider.generateObject({
      model: 'm',
      system: 's',
      prompt: 'p',
      schema: {},
      metadata,
    });
    expect(calls).toBe(2);
    expect(result.object).toEqual({ ok: true });
  });

  it('retries invalid JSON once then throws a typed error', async () => {
    let calls = 0;
    const provider = new OpenAICompatibleProvider({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'k',
      defaultModel: 'm',
      fetchImpl: (async () => {
        calls += 1;
        return okResponse('not json');
      }) as typeof fetch,
    });
    await expect(
      provider.generateObject({ model: 'm', system: 's', prompt: 'p', schema: {}, metadata }),
    ).rejects.toBeInstanceOf(LLMProviderError);
    expect(calls).toBe(2);
  });

  it('does not retry auth failures', async () => {
    let calls = 0;
    const provider = new OpenAICompatibleProvider({
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'k',
      defaultModel: 'm',
      fetchImpl: (async () => {
        calls += 1;
        return { ok: false, status: 401, headers: new Headers(), text: async () => 'nope' } as unknown as Response;
      }) as typeof fetch,
    });
    await expect(
      provider.generateObject({ model: 'm', system: 's', prompt: 'p', schema: {}, metadata }),
    ).rejects.toThrow(/401/);
    expect(calls).toBe(1);
  });
});

describe('provider selection', () => {
  it('falls back to mock when no key is configured', () => {
    const prev = process.env.LLM_PROVIDER;
    const prevKey = process.env.LLM_API_KEY;
    delete process.env.LLM_PROVIDER;
    delete process.env.LLM_API_KEY;
    const selection = createLLMProviderFromEnv();
    expect(selection.provider.name).toBe('mock');
    expect(selection.configured).toBe(false);
    if (prev !== undefined) process.env.LLM_PROVIDER = prev;
    if (prevKey !== undefined) process.env.LLM_API_KEY = prevKey;
  });
});
