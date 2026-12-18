import { and, eq } from 'drizzle-orm';
import {
  DiscoverRequestSchema,
  KeywordImportItemSchema,
  type KeywordSuggestion,
} from '@asf/contracts';
import { runKeywordResearchAgent } from '@asf/agents';
import { keywords as keywordsTable, type Database, type Job, type Keyword } from '@asf/db';
import { normalizeKeyword } from '@asf/shared';
import type { WorkflowContext } from './context';

export interface ImportKeywordsResult {
  imported: number;
  skipped: number;
  ids: string[];
  errors: Array<{ index: number; message: string }>;
}

/** Insert keyword rows; duplicates (same normalized keyword/locale/country) are skipped. */
export async function importKeywords(
  db: Database,
  workspaceId: string,
  items: unknown[],
  defaultProvider = 'csv-import',
): Promise<ImportKeywordsResult> {
  let imported = 0;
  let skipped = 0;
  const ids: string[] = [];
  const errors: Array<{ index: number; message: string }> = [];

  for (let i = 0; i < items.length; i += 1) {
    const parsed = KeywordImportItemSchema.safeParse(items[i]);
    if (!parsed.success) {
      errors.push({ index: i, message: parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') });
      continue;
    }
    const item = parsed.data;
    const normalized = normalizeKeyword(item.keyword);
    if (!normalized) {
      errors.push({ index: i, message: 'keyword normalizes to empty string' });
      continue;
    }
    const snapshot: Record<string, unknown> = { ...(item.serpSnapshot ?? {}) };
    if (item.business_model?.length) snapshot.business_model = item.business_model;
    if (item.differentiation_notes) snapshot.differentiation_notes = item.differentiation_notes;

    const inserted = await db
      .insert(keywordsTable)
      .values({
        workspaceId,
        keyword: item.keyword.trim(),
        normalizedKeyword: normalized,
        locale: item.locale,
        country: item.country,
        intent: item.intent ?? null,
        volume: item.volume ?? null,
        cpc: item.cpc !== undefined && item.cpc !== null ? item.cpc.toFixed(4) : null,
        difficulty: item.difficulty !== undefined && item.difficulty !== null ? item.difficulty.toFixed(2) : null,
        provider: item.provider ?? defaultProvider,
        providerRecordId: item.providerRecordId ?? null,
        metricsAsOf: item.metricsAsOf && /^\d{4}-\d{2}-\d{2}$/.test(item.metricsAsOf) ? item.metricsAsOf : null,
        serpSnapshot: snapshot,
        evidence: item.evidence ?? [],
        confidence: item.confidence !== undefined && item.confidence !== null ? item.confidence.toFixed(2) : null,
        windowStart: item.window_start ?? null,
        windowExpireAt: item.window_expire_at ?? null,
        seasonality: item.seasonality ?? null,
        eventName: item.event_name ?? null,
        keywordCluster: item.keyword_cluster ?? null,
        originalityNotes: item.originality_notes ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: keywordsTable.id });

    if (inserted.length > 0) {
      imported += 1;
      ids.push(inserted[0].id);
    } else {
      skipped += 1;
    }
  }
  return { imported, skipped, ids, errors };
}

function suggestionToImport(s: KeywordSuggestion): Record<string, unknown> {
  return {
    keyword: s.keyword,
    locale: s.locale,
    country: s.country,
    intent: s.intent,
    volume: s.volume,
    cpc: s.cpc,
    difficulty: s.difficulty,
    provider: s.warnings.some((w) => w.includes('mock')) ? 'mock-keyword-research' : 'keyword-research',
    confidence: s.confidence,
    metricsAsOf: undefined,
    serpSnapshot: {
      page_type: s.page_type,
      user_task: s.user_task,
      serp_gap: s.serp_gap,
      warnings: s.warnings,
      evidence_ids: s.evidence_ids,
    },
  };
}

/** Job handler: DISCOVER_KEYWORDS → Keyword Research Agent → keywords table. */
export async function handleDiscoverKeywords(
  ctx: WorkflowContext,
  job: Job,
): Promise<Record<string, unknown>> {
  const parsed = DiscoverRequestSchema.safeParse(job.payload);
  if (!parsed.success) throw new Error(`Invalid discover payload: ${parsed.error.issues[0]?.message ?? 'unknown'}`);
  const input = parsed.data;
  const result = await runKeywordResearchAgent({
    db: ctx.db,
    llm: ctx.llm,
    workspaceId: job.workspaceId,
    projectId: job.projectId,
    jobId: job.id,
    seeds: input.seed_keywords,
    locale: input.locale,
    country: input.country,
    maxSuggestions: input.max_suggestions,
  });
  const importResult = await importKeywords(ctx.db, job.workspaceId, result.output.keywords.map(suggestionToImport), 'keyword-research');
  return {
    created: importResult.imported,
    skipped: importResult.skipped,
    suggestions: result.output.keywords.length,
    agentRunId: result.runId,
  };
}

export async function getKeywordByOpportunityOrKeywordId(
  db: Database,
  id: string,
): Promise<{ keyword: Keyword; opportunityId?: string } | null> {
  const byId = await db.select().from(keywordsTable).where(eq(keywordsTable.id, id)).limit(1);
  if (byId[0]) return { keyword: byId[0] };

  const opportunitiesTable = await import('@asf/db').then((m) => m.opportunities);
  const opp = await db.select().from(opportunitiesTable).where(eq(opportunitiesTable.id, id)).limit(1);
  if (!opp[0]) return null;
  const kw = await db.select().from(keywordsTable).where(eq(keywordsTable.id, opp[0].keywordId)).limit(1);
  if (!kw[0]) return null;
  return { keyword: kw[0], opportunityId: opp[0].id };
}

export function normalizeLocale(locale: string): string {
  return locale.split('-')[0]!.toLowerCase();
}

export { and, eq };
