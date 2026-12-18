import { z } from 'zod';

/** One post-release measurement row. Never store an invented value: omit the row instead. */
export const MetricRowSchema = z.object({
  metric_source: z.string().min(1).max(80),
  metric_name: z.string().min(1).max(120),
  metric_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dimension: z.record(z.string(), z.unknown()).default({}),
  value: z.number().finite(),
  unit: z.string().max(40).optional(),
});
export type MetricRow = z.infer<typeof MetricRowSchema>;

export const MetricsImportRequestSchema = z.union([
  z.object({
    format: z.literal('json').default('json'),
    rows: z.array(MetricRowSchema).min(1).max(5000),
  }),
  z.object({
    format: z.literal('csv'),
    csv: z.string().min(1).max(2_000_000),
  }),
]);
export type MetricsImportRequest = z.infer<typeof MetricsImportRequestSchema>;

export const MetricSourceSchema = z.enum(['gsc', 'analytics', 'crawler_logs', 'manual']);
export type MetricSource = z.infer<typeof MetricSourceSchema>;

export const FreshnessSchema = z.object({
  state: z.enum(['unknown', 'upcoming', 'active', 'expiring', 'expired']),
  start: z.string().nullable(),
  expire: z.string().nullable(),
  daysRemaining: z.number().int().nullable(),
  seasonality: z.string().nullable(),
  eventName: z.string().nullable(),
});
export type Freshness = z.infer<typeof FreshnessSchema>;

export const OutcomeSummarySchema = z.object({
  projectId: z.string(),
  generatedAt: z.string(),
  hasData: z.boolean(),
  latestMetricDate: z.string().nullable(),
  sources: z.array(z.string()),
  index: z.object({ indexablePages: z.number().int(), indexedUrls: z.number().nullable() }),
  search: z.object({ clicks: z.number(), impressions: z.number(), ctr: z.number().nullable() }),
  traffic: z.object({ visits: z.number(), aiReferrals: z.number() }),
  crawlers: z.object({
    totalHits: z.number(),
    bots: z.array(z.object({ bot: z.string(), hits: z.number() })),
  }),
  signals: z.object({
    hasCrawlerData: z.boolean(),
    hasIndexData: z.boolean(),
    hasSearchData: z.boolean(),
    hasTrafficData: z.boolean(),
    hasAiReferralData: z.boolean(),
  }),
  freshness: FreshnessSchema,
  warnings: z.array(z.string()),
});
export type OutcomeSummary = z.infer<typeof OutcomeSummarySchema>;
