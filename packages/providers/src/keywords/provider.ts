/**
 * Keyword / SERP provider adapters (PRD §4.3).
 *
 * MVP supports:
 *  - CSV import (implemented in csv.ts)
 *  - an authorized HTTP keyword API adapter (generic JSON contract)
 *  - a manual provider for seed-only discovery (metrics always null)
 *
 * Scraping Google SERPs is explicitly not implemented; the SERP provider is
 * disabled unless an approved data source is configured.
 */

export interface KeywordSuggestion {
  keyword: string;
  volume?: number | null;
  cpc?: number | null;
  difficulty?: number | null;
  intent?: string;
  providerRecordId?: string;
  metricsAsOf?: string;
  confidence?: number | null;
}

export interface KeywordMetric {
  keyword: string;
  volume: number | null;
  cpc: number | null;
  difficulty: number | null;
  providerRecordId?: string;
  metricsAsOf?: string;
}

export interface KeywordProvider {
  name: string;
  suggest(seed: string, locale: string, country: string): Promise<KeywordSuggestion[]>;
  metrics(keywords: string[], locale: string, country: string): Promise<KeywordMetric[]>;
}

export interface SerpSnapshot {
  query: string;
  locale: string;
  country: string;
  features: Record<string, unknown>;
  capturedAt: string;
  provider: string;
}

export interface SerpProvider {
  name: string;
  inspect(query: string, locale: string, country: string): Promise<SerpSnapshot>;
}

export class ProviderNotConfiguredError extends Error {
  constructor(name: string) {
    super(`${name} is not configured — no scraping fallback is available`);
    this.name = 'ProviderNotConfiguredError';
  }
}

/** Seed-only provider: suggests the seed itself with EVERY metric null. */
export class ManualKeywordProvider implements KeywordProvider {
  name = 'manual';
  async suggest(seed: string): Promise<KeywordSuggestion[]> {
    return [{ keyword: seed, volume: null, cpc: null, difficulty: null }];
  }
  async metrics(keywords: string[]): Promise<KeywordMetric[]> {
    return keywords.map((keyword) => ({ keyword, volume: null, cpc: null, difficulty: null }));
  }
}

export class DisabledSerpProvider implements SerpProvider {
  name = 'disabled';
  async inspect(): Promise<SerpSnapshot> {
    throw new ProviderNotConfiguredError('SERP provider (enable an approved provider with SERP_PROVIDER)');
  }
}

export interface HttpKeywordProviderOptions {
  endpoint: string;
  apiKey: string;
  name?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Generic adapter for an authorized keyword data API. Expected response shape:
 *   { keywords: [{ keyword, volume?, cpc?, difficulty?, intent?, record_id? }] }
 * The endpoint and key come from env; no vendor SDK touches business modules.
 */
export class HttpKeywordProvider implements KeywordProvider {
  name: string;
  private readonly endpoint: string;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: HttpKeywordProviderOptions) {
    this.endpoint = options.endpoint;
    this.apiKey = options.apiKey;
    this.name = options.name ?? 'http-keyword-api';
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  }

  async suggest(seed: string, locale: string, country: string): Promise<KeywordSuggestion[]> {
    const data = await this.call({ action: 'suggest', seed, locale, country });
    return data.map((row) => ({
      keyword: String(row.keyword ?? ''),
      volume: typeof row.volume === 'number' ? row.volume : null,
      cpc: typeof row.cpc === 'number' ? row.cpc : null,
      difficulty: typeof row.difficulty === 'number' ? row.difficulty : null,
      intent: typeof row.intent === 'string' ? row.intent : undefined,
      providerRecordId: row.record_id !== undefined ? String(row.record_id) : undefined,
      metricsAsOf: typeof row.metrics_as_of === 'string' ? row.metrics_as_of : undefined,
    }));
  }

  async metrics(keywords: string[], locale: string, country: string): Promise<KeywordMetric[]> {
    const data = await this.call({ action: 'metrics', keywords, locale, country });
    return data.map((row) => ({
      keyword: String(row.keyword ?? ''),
      volume: typeof row.volume === 'number' ? row.volume : null,
      cpc: typeof row.cpc === 'number' ? row.cpc : null,
      difficulty: typeof row.difficulty === 'number' ? row.difficulty : null,
      providerRecordId: row.record_id !== undefined ? String(row.record_id) : undefined,
      metricsAsOf: typeof row.metrics_as_of === 'string' ? row.metrics_as_of : undefined,
    }));
  }

  private async call(body: Record<string, unknown>): Promise<Array<Record<string, unknown>>> {
    const res = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Keyword provider responded ${res.status}`);
    const json = (await res.json()) as { keywords?: Array<Record<string, unknown>> };
    if (!Array.isArray(json.keywords)) throw new Error('Keyword provider response missing keywords[]');
    return json.keywords;
  }
}

export function createKeywordProviderFromEnv(): KeywordProvider {
  const kind = (process.env.KEYWORD_PROVIDER ?? 'manual').toLowerCase();
  if (kind === 'http' || kind === 'http_json') {
    const endpoint = process.env.KEYWORD_API_URL;
    const apiKey = process.env.KEYWORD_API_KEY;
    if (endpoint && apiKey) return new HttpKeywordProvider({ endpoint, apiKey });
  }
  return new ManualKeywordProvider();
}
