import { describe, expect, it } from 'vitest';
import { computeFreshness, computeOutcome, parseMetricsCsv } from '@asf/workflow';

const now = new Date('2026-12-18T12:00:00Z');

describe('computeFreshness', () => {
  it('returns unknown when there is no window', () => {
    expect(computeFreshness(null, null, null, null, now).state).toBe('unknown');
  });
  it('classifies upcoming / active / expiring / expired', () => {
    expect(computeFreshness('2026-12-25', '2027-01-15', 'winter', null, now).state).toBe('upcoming');
    expect(computeFreshness('2026-12-01', '2027-02-01', 'winter', null, now).state).toBe('active');
    expect(computeFreshness('2026-12-01', '2026-12-21', 'winter', null, now).state).toBe('expiring');
    expect(computeFreshness('2026-12-01', '2026-12-17', 'winter', null, now).state).toBe('expired');
  });
  it('reports daysRemaining relative to the window end', () => {
    expect(computeFreshness(null, '2026-12-21', null, null, now).daysRemaining).toBe(3);
    expect(computeFreshness(null, '2026-12-17', null, null, now).daysRemaining).toBe(-1);
    expect(computeFreshness(null, null, null, null, now).daysRemaining).toBeNull();
  });
});

describe('computeOutcome', () => {
  const base = { projectId: 'p1', indexablePages: 18, now };

  it('does not invent data when no metrics exist', () => {
    const out = computeOutcome({ ...base, rows: [] });
    expect(out.hasData).toBe(false);
    expect(out.index.indexedUrls).toBeNull();
    expect(out.signals.hasSearchData).toBe(false);
    expect(out.warnings.join(' ')).toContain('NO_METRICS');
    expect(out.search.clicks).toBe(0);
    expect(out.traffic.visits).toBe(0);
  });

  it('aggregates GSC / analytics / crawler rows and signals', () => {
    const out = computeOutcome({
      ...base,
      rows: [
        { metricSource: 'gsc', metricName: 'search_clicks', metricDate: '2026-12-18', dimension: {}, value: 42 },
        { metricSource: 'gsc', metricName: 'search_impressions', metricDate: '2026-12-18', dimension: {}, value: 1200 },
        { metricSource: 'gsc', metricName: 'indexed_urls', metricDate: '2026-12-18', dimension: {}, value: 18 },
        { metricSource: 'analytics', metricName: 'visits', metricDate: '2026-12-18', dimension: {}, value: 95 },
        { metricSource: 'analytics', metricName: 'ai_referral_visits', metricDate: '2026-12-18', dimension: {}, value: 3 },
        { metricSource: 'crawler_logs', metricName: 'crawler_hits', metricDate: '2026-12-18', dimension: { bot: 'Googlebot' }, value: 100 },
        { metricSource: 'crawler_logs', metricName: 'crawler_hits', metricDate: '2026-12-18', dimension: { bot: 'Bingbot' }, value: 20 },
        { metricSource: 'crawler_logs', metricName: 'crawler_hits', metricDate: '2026-12-18', dimension: { bot: 'OAI-SearchBot' }, value: 5 },
      ],
    });
    expect(out.hasData).toBe(true);
    expect(out.index.indexedUrls).toBe(18);
    expect(out.search).toEqual({ clicks: 42, impressions: 1200, ctr: 3.5 });
    expect(out.traffic).toEqual({ visits: 95, aiReferrals: 3 });
    expect(out.crawlers.totalHits).toBe(125);
    expect(out.crawlers.bots[0]).toEqual({ bot: 'Googlebot', hits: 100 });
    expect(out.signals.hasCrawlerData).toBe(true);
    expect(out.signals.hasAiReferralData).toBe(true);
    expect(out.latestMetricDate).toBe('2026-12-18');
    expect(out.sources).toEqual(['analytics', 'crawler_logs', 'gsc']);
    expect(out.warnings).toEqual([]);
  });

  it('flags an expired content window', () => {
    const out = computeOutcome({
      ...base,
      rows: [],
      freshness: computeFreshness('2026-12-01', '2026-12-17', null, null, now),
    });
    expect(out.warnings.join(' ')).toContain('WINDOW_EXPIRED');
  });
});

describe('parseMetricsCsv', () => {
  it('parses rows including JSON and key=value dimensions', () => {
    const csv = [
      'metric_source,metric_name,metric_date,value,unit,dimension',
      'gsc,search_clicks,2026-12-18,42,clicks,',
      'crawler_logs,crawler_hits,2026-12-18,120,hits,"{""bot"":""Googlebot""}"',
      'manual,visits,2026-12-18,9,visits,"source=reddit;country=US"',
    ].join('\n');
    const rows = parseMetricsCsv(csv);
    expect(rows).toHaveLength(3);
    expect(rows[1].dimension).toEqual({ bot: 'Googlebot' });
    expect(rows[2].dimension).toEqual({ source: 'reddit', country: 'US' });
    expect(rows[0].value).toBe(42);
  });

  it('throws with row numbers for invalid rows and missing columns', () => {
    expect(() => parseMetricsCsv('metric_source,value\ngsc,1')).toThrow(/缺少必需列/);
    expect(() =>
      parseMetricsCsv('metric_source,metric_name,metric_date,value\ngsc,clicks,2026-12-18,not-a-number'),
    ).toThrow(/第 2 行/);
    expect(() =>
      parseMetricsCsv('metric_source,metric_name,metric_date,value\ngsc,clicks,18-12-2026,1'),
    ).toThrow(/第 2 行/);
  });
});
