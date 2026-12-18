import { eq } from 'drizzle-orm';
import {
  MetricRowSchema,
  OutcomeSummarySchema,
  type Freshness,
  type MetricRow,
  type OutcomeSummary,
} from '@asf/contracts';
import {
  keywords as keywordsTable,
  metrics,
  pages as pagesTable,
  type Database,
  type Metric,
  type Project,
} from '@asf/db';
import { parseCsv } from '@asf/providers';

const DAY_MS = 86_400_000;

function parseDateOnly(value: string): number {
  return Date.parse(`${value}T00:00:00Z`);
}

/** Window states for a keyword/project. Date-only values are compared in UTC. */
export function computeFreshness(
  windowStart: string | null | undefined,
  windowExpireAt: string | null | undefined,
  seasonality: string | null | undefined,
  eventName: string | null | undefined,
  now: Date = new Date(),
): Freshness {
  const start = windowStart ?? null;
  const expire = windowExpireAt ?? null;
  const seasonalityValue = seasonality ?? null;
  const eventValue = eventName ?? null;

  if (!start && !expire) {
    return {
      state: 'unknown',
      start: null,
      expire: null,
      daysRemaining: null,
      seasonality: seasonalityValue,
      eventName: eventValue,
    };
  }

  const today = parseDateOnly(now.toISOString().slice(0, 10));
  const startMs = start ? parseDateOnly(start) : null;
  const expireMs = expire ? parseDateOnly(expire) : null;
  const daysRemaining = expireMs === null ? null : Math.ceil((expireMs - today) / DAY_MS);

  let state: Freshness['state'] = 'active';
  if (startMs !== null && today < startMs) state = 'upcoming';
  else if (expireMs !== null && today > expireMs) state = 'expired';
  else if (expireMs !== null && expireMs - today <= 7 * DAY_MS) state = 'expiring';

  return {
    state,
    start,
    expire,
    daysRemaining,
    seasonality: seasonalityValue,
    eventName: eventValue,
  };
}

/**
 * Parse a metrics CSV. Required columns:
 *   metric_source,metric_name,metric_date,value
 * Optional: unit, dimension
 * dimension accepts JSON (e.g. {"bot":"Googlebot"}) or key=value;key2=value2.
 * Rows that fail validation throw with the row number — no silent coercion.
 */
export function parseMetricsCsv(text: string): MetricRow[] {
  const table = parseCsv(text);
  if (table.length === 0) return [];
  const headers = table[0].map((h) => h.trim().toLowerCase());
  for (const required of ['metric_source', 'metric_name', 'metric_date', 'value']) {
    if (!headers.includes(required)) throw new Error(`metrics CSV 缺少必需列: ${required}`);
  }
  const idx = (name: string) => headers.indexOf(name);

  const rows: MetricRow[] = [];
  for (let r = 1; r < table.length; r += 1) {
    const cells = table[r];
    const get = (name: string): string => {
      const i = idx(name);
      return i >= 0 ? (cells[i] ?? '').trim() : '';
    };
    const dimensionText = get('dimension');
    let dimension: Record<string, unknown> = {};
    if (dimensionText) {
      try {
        const parsed = JSON.parse(dimensionText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
        dimension = parsed as Record<string, unknown>;
      } catch {
        const out: Record<string, unknown> = {};
        for (const pair of dimensionText.split(';')) {
          const at = pair.indexOf('=');
          if (at > 0) out[pair.slice(0, at).trim()] = pair.slice(at + 1).trim();
        }
        dimension = out;
      }
    }
    const rawValue = get('value');
    const value = rawValue === '' ? NaN : Number(rawValue);
    const candidate = {
      metric_source: get('metric_source'),
      metric_name: get('metric_name'),
      metric_date: get('metric_date'),
      dimension,
      value,
      ...(get('unit') ? { unit: get('unit') } : {}),
    };
    const parsed = MetricRowSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new Error(`metrics CSV 第 ${r + 1} 行校验失败: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
    }
    rows.push(parsed.data);
  }
  return rows;
}

export interface ImportMetricsResult {
  upserted: number;
  dates: string[];
  sources: string[];
}

/**
 * Idempotent import: the unique key is
 * (project_id, metric_source, metric_name, dimension, metric_date).
 * Re-importing the same report updates the value instead of duplicating rows.
 */
export async function importMetrics(
  db: Database,
  workspaceId: string,
  projectId: string,
  rows: MetricRow[],
): Promise<ImportMetricsResult> {
  let upserted = 0;
  const dates = new Set<string>();
  const sources = new Set<string>();
  for (const raw of rows) {
    const row = MetricRowSchema.parse(raw);
    const metricName = row.metric_name.trim().toLowerCase();
    const metricSource = row.metric_source.trim().toLowerCase();
    await db
      .insert(metrics)
      .values({
        workspaceId,
        projectId,
        metricSource,
        metricName,
        metricDate: row.metric_date,
        dimension: row.dimension ?? {},
        value: row.value.toFixed(4),
        unit: row.unit ?? null,
        fetchedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [metrics.projectId, metrics.metricSource, metrics.metricName, metrics.dimension, metrics.metricDate],
        set: {
          value: row.value.toFixed(4),
          unit: row.unit ?? null,
          fetchedAt: new Date(),
        },
      });
    upserted += 1;
    dates.add(row.metric_date);
    sources.add(metricSource);
  }
  return {
    upserted,
    dates: [...dates].sort(),
    sources: [...sources].sort(),
  };
}

export interface OutcomeMetricInput {
  metricSource: string;
  metricName: string;
  metricDate: string;
  dimension: Record<string, unknown>;
  value: number;
}

/**
 * Pure aggregation for the "Live Outcome" card. Only supplied metrics are
 * used; absent sources remain null/0 with an explicit signal=false + warning.
 * Metric vocabulary (lower-case snake):
 *   indexed_urls, search_clicks, search_impressions,
 *   visits, ai_referral_visits, crawler_hits(dimension.bot), conversions
 */
export function computeOutcome(input: {
  projectId: string;
  indexablePages: number;
  rows: OutcomeMetricInput[];
  freshness?: Freshness;
  now?: Date;
}): OutcomeSummary {
  const rows = input.rows;
  const now = input.now ?? new Date();
  const totals = new Map<string, number>();
  for (const row of rows) {
    const name = row.metricName.toLowerCase();
    totals.set(name, (totals.get(name) ?? 0) + Number(row.value));
  }

  const botTotals = new Map<string, number>();
  for (const row of rows) {
    if (row.metricName.toLowerCase() !== 'crawler_hits') continue;
    const bot = typeof row.dimension?.bot === 'string' ? row.dimension.bot : 'unknown';
    botTotals.set(bot, (botTotals.get(bot) ?? 0) + Number(row.value));
  }
  const bots = [...botTotals.entries()]
    .map(([bot, hits]) => ({ bot, hits }))
    .sort((a, b) => b.hits - a.hits);
  const totalHits = bots.reduce((sum, b) => sum + b.hits, 0);

  const clicks = totals.get('search_clicks') ?? 0;
  const impressions = totals.get('search_impressions') ?? 0;
  const indexed = totals.has('indexed_urls') ? totals.get('indexed_urls')! : null;
  const visits = totals.get('visits') ?? 0;
  const aiReferrals = totals.get('ai_referral_visits') ?? 0;

  const hasSearchData = totals.has('search_clicks') || totals.has('search_impressions');
  const hasTrafficData = totals.has('visits');
  const hasAiReferralData = totals.has('ai_referral_visits');
  const hasCrawlerData = rows.some((r) => r.metricName.toLowerCase() === 'crawler_hits');
  const hasIndexData = indexed !== null;
  const latestMetricDate = rows.length
    ? rows.map((r) => r.metricDate).sort().at(-1) ?? null
    : null;
  const sources = [...new Set(rows.map((r) => r.metricSource))].sort();
  const hasData = rows.length > 0;

  const freshness: Freshness = input.freshness ?? {
    state: 'unknown',
    start: null,
    expire: null,
    daysRemaining: null,
    seasonality: null,
    eventName: null,
  };

  const warnings: string[] = [];
  if (!hasData) warnings.push('NO_METRICS: 尚未导入发布后数据');
  else {
    if (!hasSearchData) warnings.push('NO_SEARCH_DATA: 尚无搜索点击/曝光数据');
    if (!hasCrawlerData) warnings.push('NO_CRAWLER_DATA: 尚无爬虫到访数据');
    if (!hasIndexData) warnings.push('NO_INDEX_DATA: 尚无收录 URL 数据');
  }
  if (freshness.state === 'expired') warnings.push('WINDOW_EXPIRED: 内容窗口已过期，应复核或下架');
  if (freshness.state === 'expiring') warnings.push('WINDOW_EXPIRING: 内容窗口 7 天内到期');

  const round = (n: number) => Math.round(n * 100) / 100;

  return OutcomeSummarySchema.parse({
    projectId: input.projectId,
    generatedAt: now.toISOString(),
    hasData,
    latestMetricDate,
    sources,
    index: {
      indexablePages: input.indexablePages,
      indexedUrls: indexed === null ? null : Math.round(indexed),
    },
    search: {
      clicks: round(clicks),
      impressions: round(impressions),
      ctr: impressions > 0 ? round((clicks / impressions) * 100) : null,
    },
    traffic: { visits: round(visits), aiReferrals: round(aiReferrals) },
    crawlers: { totalHits: round(totalHits), bots: bots.map((b) => ({ bot: b.bot, hits: round(b.hits) })) },
    signals: {
      hasCrawlerData,
      hasIndexData,
      hasSearchData,
      hasTrafficData,
      hasAiReferralData,
    },
    freshness,
    warnings,
  });
}

export async function computeProjectOutcome(
  db: Database,
  project: Project,
  now: Date = new Date(),
): Promise<OutcomeSummary> {
  const [metricRows, pageRows] = await Promise.all([
    db.select().from(metrics).where(eq(metrics.projectId, project.id)),
    db
      .select({ slug: pagesTable.slug, indexingPolicy: pagesTable.indexingPolicy })
      .from(pagesTable)
      .where(eq(pagesTable.projectId, project.id)),
  ]);

  const brief = (project.brief ?? {}) as Record<string, unknown>;
  let window: { start: string | null; expire: string | null; seasonality: string | null; eventName: string | null } = {
    start: null,
    expire: null,
    seasonality: null,
    eventName: null,
  };
  if (typeof brief.keyword_id === 'string') {
    const [kw] = await db
      .select()
      .from(keywordsTable)
      .where(eq(keywordsTable.id, brief.keyword_id))
      .limit(1);
    if (kw) {
      window = {
        start: kw.windowStart,
        expire: kw.windowExpireAt,
        seasonality: kw.seasonality,
        eventName: kw.eventName,
      };
    }
  }

  const rows: OutcomeMetricInput[] = metricRows.map((m: Metric) => ({
    metricSource: m.metricSource,
    metricName: m.metricName,
    metricDate: m.metricDate,
    dimension: m.dimension,
    value: Number(m.value ?? 0),
  }));

  return computeOutcome({
    projectId: project.id,
    indexablePages: pageRows.filter((p) => p.indexingPolicy === 'index').length,
    rows,
    freshness: computeFreshness(window.start, window.expire, window.seasonality, window.eventName, now),
    now,
  });
}
