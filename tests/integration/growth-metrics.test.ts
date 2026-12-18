import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  getOrCreateDefaultWorkspace,
  keywords,
  metrics,
  opportunities,
  projects,
} from '@asf/db';
import {
  computeProjectOutcome,
  convertOpportunityToProject,
  importMetrics,
  importKeywords,
  parseMetricsCsv,
} from '@asf/workflow';
import { makeTestDb, type TestDb } from '../helpers/test-db';

let t: TestDb;
let workspaceId: string;

beforeEach(async () => {
  t = await makeTestDb();
  const ws = await getOrCreateDefaultWorkspace(t.db);
  workspaceId = ws.id;
});

afterEach(async () => {
  await t.close();
});

describe('post-release metrics ingestion (idempotent upsert + outcome)', () => {
  it('imports CSV metrics, upserts on the unique key, and computes the outcome', async () => {
    const [project] = await t.db
      .insert(projects)
      .values({ workspaceId, name: 'Metrics Test', slug: 'metrics-test', siteType: 'calculator' })
      .returning();

    const csv = [
      'metric_source,metric_name,metric_date,value,unit,dimension',
      'gsc,search_clicks,2026-12-18,42,clicks,',
      'gsc,search_impressions,2026-12-18,1200,impressions,',
      'gsc,indexed_urls,2026-12-18,18,urls,',
      'analytics,visits,2026-12-18,95,visits,',
      'analytics,ai_referral_visits,2026-12-18,3,visits,',
      'crawler_logs,crawler_hits,2026-12-18,100,hits,"{""bot"":""Googlebot""}"',
      'crawler_logs,crawler_hits,2026-12-18,20,hits,"{""bot"":""Bingbot""}"',
    ].join('\n');
    const rows = parseMetricsCsv(csv);
    const first = await importMetrics(t.db, workspaceId, project.id, rows);
    expect(first.upserted).toBe(7);
    expect(first.sources).toEqual(['analytics', 'crawler_logs', 'gsc']);

    // Same unique key value update → no duplicate row, value replaced.
    await importMetrics(t.db, workspaceId, project.id, [
      { metric_source: 'gsc', metric_name: 'search_clicks', metric_date: '2026-12-18', dimension: {}, value: 50 },
    ]);
    const saved = await t.db.select().from(metrics).where(eq(metrics.projectId, project.id));
    expect(saved).toHaveLength(7);
    expect(Number(saved.find((m) => m.metricName === 'search_clicks')!.value)).toBe(50);

    const outcome = await computeProjectOutcome(t.db, project);
    expect(outcome.hasData).toBe(true);
    expect(outcome.search.clicks).toBe(50);
    expect(outcome.search.impressions).toBe(1200);
    expect(outcome.index.indexedUrls).toBe(18);
    expect(outcome.traffic.visits).toBe(95);
    expect(outcome.traffic.aiReferrals).toBe(3);
    expect(outcome.crawlers.totalHits).toBe(120);
    expect(outcome.crawlers.bots.map((b) => b.bot)).toEqual(['Googlebot', 'Bingbot']);
    expect(outcome.latestMetricDate).toBe('2026-12-18');

    // A fresh project without metrics reports "no data" instead of zeros pretending to be real.
    const [empty] = await t.db
      .insert(projects)
      .values({ workspaceId, name: 'No Metrics', slug: 'no-metrics', siteType: 'calculator' })
      .returning();
    const none = await computeProjectOutcome(t.db, empty);
    expect(none.hasData).toBe(false);
    expect(none.warnings.join(' ')).toContain('NO_METRICS');
  });
});

describe('lifecycle fields on keyword import', () => {
  it('stores window / seasonality / cluster / originality notes', async () => {
    const result = await importKeywords(t.db, workspaceId, [
      {
        keyword: 'new year bingo ideas',
        locale: 'en-US',
        country: 'US',
        volume: 1300,
        difficulty: 11.1,
        business_model: ['display_ads'],
        differentiation_notes: 'Friends guess your three chosen bingo squares.',
        window_start: '2026-12-20',
        window_expire_at: '2027-01-15',
        seasonality: 'new-year',
        event_name: 'New Year 2027',
        keyword_cluster: 'new-year-bingo',
        originality_notes: 'Original friend-guessing game loop',
      },
    ]);
    expect(result.imported).toBe(1);
    const [kw] = await t.db.select().from(keywords).where(eq(keywords.id, result.ids[0]));
    expect(kw.windowStart).toBe('2026-12-20');
    expect(kw.windowExpireAt).toBe('2027-01-15');
    expect(kw.seasonality).toBe('new-year');
    expect(kw.eventName).toBe('New Year 2027');
    expect(kw.keywordCluster).toBe('new-year-bingo');
    expect(kw.originalityNotes).toContain('friend-guessing');
  });
});

describe('same-keyword collision gate (Hackathon 39× headbop lesson)', () => {
  it('refuses a second project for the same primary keyword unless explicitly allowed', async () => {
    const imported = await importKeywords(t.db, workspaceId, [
      {
        keyword: 'percentage calculator',
        locale: 'en-US',
        country: 'US',
        volume: 14800,
        difficulty: 24,
        business_model: ['display_ads'],
        differentiation_notes: 'Three-mode calculator with worked examples.',
      },
    ]);
    const keywordId = imported.ids[0];
    const [opp] = await t.db
      .insert(opportunities)
      .values({
        workspaceId,
        keywordId,
        decision: 'shortlist',
        score: '75.60',
        subscores: {},
        missingData: [],
        riskFlags: [],
        businessModel: [],
        buildScope: {},
      })
      .returning();
    // Simulate an existing live project for this keyword.
    await t.db.insert(projects).values({
      workspaceId,
      name: 'Existing',
      slug: 'existing-same-keyword',
      siteType: 'calculator',
      primaryKeyword: 'percentage calculator',
      status: 'deployed',
    });

    await expect(
      convertOpportunityToProject(t.db, workspaceId, opp.id, {
        site_type: 'calculator',
        framework: 'astro',
        project_slug: 'second-same-keyword',
        approval_reason: 'Would be a duplicate test.',
      }),
    ).rejects.toMatchObject({ code: 'DUPLICATE_KEYWORD', status: 409 });

    // Explicit opt-in is allowed (intentional same-keyword experiment).
    const allowed = await convertOpportunityToProject(t.db, workspaceId, opp.id, {
      site_type: 'calculator',
      framework: 'astro',
      project_slug: 'second-same-keyword',
      approval_reason: 'Intentional same-keyword experiment.',
      allow_duplicate_keyword: true,
    });
    expect(allowed.project.slug).toBe('second-same-keyword');
    expect((allowed.project.brief as Record<string, unknown>).keyword_cluster).toBe('percentage calculator');
  });
});
