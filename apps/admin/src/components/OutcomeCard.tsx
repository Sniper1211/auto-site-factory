import type { OutcomeSummary } from '@asf/contracts';
import { dt, num } from '@/lib/labels';

const FRESHNESS_LABEL: Record<string, string> = {
  unknown: '无时间窗',
  upcoming: '即将开始',
  active: '生效中',
  expiring: '即将到期',
  expired: '已过期',
};

const FRESHNESS_TONE: Record<string, string> = {
  unknown: 'bg-slate-100 text-slate-500',
  upcoming: 'bg-sky-50 text-sky-700',
  active: 'bg-emerald-50 text-emerald-700',
  expiring: 'bg-amber-50 text-amber-800',
  expired: 'bg-red-50 text-red-700',
};

export default function OutcomeCard({
  outcome,
  name,
  status,
  href,
  compact = false,
}: {
  outcome: OutcomeSummary;
  name?: string;
  status?: string;
  href?: string;
  compact?: boolean;
}) {
  const o = outcome;
  const stats: Array<[string, string, boolean]> = [
    ['收录 URL', o.index.indexedUrls === null ? '未接入' : `${num(o.index.indexedUrls, 0)} / ${o.index.indexablePages} 页`, o.signals.hasIndexData],
    ['搜索点击', o.signals.hasSearchData ? num(o.search.clicks, 0) : '未接入', o.signals.hasSearchData],
    ['搜索曝光', o.signals.hasSearchData ? num(o.search.impressions, 0) : '未接入', o.signals.hasSearchData],
    ['搜索 CTR', o.search.ctr === null ? '—' : `${num(o.search.ctr, 2)}%`, o.search.ctr !== null],
    ['访问', o.signals.hasTrafficData ? num(o.traffic.visits, 0) : '未接入', o.signals.hasTrafficData],
    ['AI 来源访问', o.signals.hasAiReferralData ? num(o.traffic.aiReferrals, 0) : '未接入', o.signals.hasAiReferralData],
    ['爬虫命中', o.signals.hasCrawlerData ? num(o.crawlers.totalHits, 0) : '未接入', o.signals.hasCrawlerData],
    ['数据来源', o.sources.length ? o.sources.join(' · ') : '—', o.hasData],
  ];

  return (
    <div className={compact ? 'rounded-lg border border-slate-200 p-3' : 'card p-5'}>
      {(name || status) && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            {href ? (
              <a href={href} className="font-semibold text-teal-700 hover:underline">
                {name}
              </a>
            ) : (
              <span className="font-semibold">{name}</span>
            )}
            {status && <span className="ml-2 text-xs text-slate-400">{status}</span>}
          </div>
          <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${FRESHNESS_TONE[o.freshness.state]}`}>
            {FRESHNESS_LABEL[o.freshness.state]}
            {o.freshness.daysRemaining !== null && o.freshness.state !== 'expired' ? ` · 剩 ${o.freshness.daysRemaining} 天` : ''}
            {o.freshness.state === 'expired' && o.freshness.daysRemaining !== null ? ` · 已过 ${Math.abs(o.freshness.daysRemaining)} 天` : ''}
          </span>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map(([label, value, ok]) => (
          <div key={label} className="rounded-md bg-slate-50 px-2 py-1.5">
            <div className="text-[11px] text-slate-500">{label}</div>
            <div className={`text-sm font-semibold ${ok ? 'text-slate-900' : 'text-slate-400'}`}>{value}</div>
          </div>
        ))}
      </div>
      {o.crawlers.bots.length > 0 && (
        <p className="mt-2 text-xs text-slate-500">
          爬虫：{o.crawlers.bots.slice(0, 6).map((b) => `${b.bot} ×${num(b.hits, 0)}`).join(' · ')}
        </p>
      )}
      <p className="mt-2 text-xs text-slate-400">
        {o.hasData ? `最新数据日期 ${o.latestMetricDate ?? '—'} · 生成 ${dt(o.generatedAt)}` : '尚未导入任何发布后指标（上方「导入指标」或调用 API）。'}
      </p>
      {o.warnings.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-xs text-amber-700">
          {o.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
