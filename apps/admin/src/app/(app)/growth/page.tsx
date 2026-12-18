import Link from 'next/link';
import { desc, eq } from 'drizzle-orm';
import { getOrCreateDefaultWorkspace, keywords as keywordsTable, projects } from '@asf/db';
import { computeFreshness, computeProjectOutcome } from '@asf/workflow';
import { StatusBadge } from '@/components/Badges';
import MetricsImportPanel from '@/components/MetricsImportPanel';
import OutcomeCard from '@/components/OutcomeCard';
import { getAdminDb } from '@/lib/db';
import { requireAdminPage } from '@/lib/auth';
import { dt, num } from '@/lib/labels';

export const dynamic = 'force-dynamic';

const FRESHNESS_LABEL: Record<string, string> = {
  unknown: '无时间窗',
  upcoming: '即将开始',
  active: '生效中',
  expiring: '即将到期',
  expired: '已过期',
};

export default async function GrowthPage() {
  await requireAdminPage();
  const db = await getAdminDb();
  const workspace = await getOrCreateDefaultWorkspace(db);

  const projectRows = await db
    .select()
    .from(projects)
    .where(eq(projects.workspaceId, workspace.id))
    .orderBy(desc(projects.createdAt));
  const keywordRows = await db
    .select()
    .from(keywordsTable)
    .where(eq(keywordsTable.workspaceId, workspace.id))
    .orderBy(desc(keywordsTable.createdAt));

  const outcomeList: Array<{ project: (typeof projectRows)[number]; outcome: Awaited<ReturnType<typeof computeProjectOutcome>> }> = [];
  for (const p of projectRows) outcomeList.push({ project: p, outcome: await computeProjectOutcome(db, p) });
  const withData = outcomeList.filter((o) => o.outcome.hasData);
  const totals = outcomeList.reduce(
    (acc, { outcome }) => {
      acc.clicks += outcome.search.clicks;
      acc.impressions += outcome.search.impressions;
      acc.visits += outcome.traffic.visits;
      acc.ai += outcome.traffic.aiReferrals;
      acc.crawlers += outcome.crawlers.totalHits;
      return acc;
    },
    { clicks: 0, impressions: 0, visits: 0, ai: 0, crawlers: 0 },
  );

  const freshnessRows = keywordRows
    .map((k) => ({
      kw: k,
      freshness: computeFreshness(k.windowStart, k.windowExpireAt, k.seasonality, k.eventName),
    }))
    .filter((x) => x.freshness.state !== 'unknown');

  const clusterMap = new Map<string, typeof projectRows>();
  for (const p of projectRows) {
    const key = (p.primaryKeyword ?? 'unknown').toLowerCase();
    clusterMap.set(key, [...(clusterMap.get(key) ?? []), p]);
  }
  const clusters = [...clusterMap.entries()];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">增长与上线结果</h1>
        <p className="mt-1 text-sm text-slate-500">
          上线之后到底发生了什么：发布后数据回填（Search Console / 分析 / 爬虫日志 / 手工 CSV）→ 上线结果卡。
          所有数字带来源与日期；<strong>没有数据就显示「未接入」，不编造</strong>。这里只做观测，不自动买量、不刷点击。
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="card p-4"><div className="text-xs text-slate-500">已上线项目有数据</div><div className="mt-1 text-2xl font-semibold">{withData.length} / {projectRows.length}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">搜索点击（合计）</div><div className="mt-1 text-2xl font-semibold">{num(totals.clicks, 0)}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">搜索曝光（合计）</div><div className="mt-1 text-2xl font-semibold">{num(totals.impressions, 0)}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">访问 / AI 来源</div><div className="mt-1 text-2xl font-semibold">{num(totals.visits, 0)} / {num(totals.ai, 0)}</div></div>
        <div className="card p-4"><div className="text-xs text-slate-500">爬虫命中</div><div className="mt-1 text-2xl font-semibold">{num(totals.crawlers, 0)}</div></div>
      </div>

      {projectRows.length > 0 && (
        <MetricsImportPanel projects={projectRows.map((p) => ({ id: p.id, name: p.name, slug: p.slug }))} />
      )}

      {freshnessRows.length > 0 && (
        <section className="card p-5">
          <h2 className="text-base font-semibold">时效窗口（季节 / 事件 / 公测窗口）</h2>
          <p className="mt-1 text-xs text-slate-500">来自关键词的 window_start / window_expire_at / seasonality；到期前 7 天提醒。</p>
          <table className="table-base mt-2">
            <thead><tr><th>关键词</th><th>窗口</th><th>季节 / 事件</th><th>状态</th></tr></thead>
            <tbody>
              {freshnessRows.map(({ kw, freshness }) => (
                <tr key={kw.id}>
                  <td>{kw.keyword}</td>
                  <td className="text-xs">{freshness.start ?? '—'} → {freshness.expire ?? '—'}</td>
                  <td className="text-xs">{[freshness.seasonality, freshness.eventName].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="text-xs">{FRESHNESS_LABEL[freshness.state]}{freshness.daysRemaining !== null ? `（${freshness.daysRemaining} 天）` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold">上线结果卡</h2>
        {outcomeList.length === 0 && <div className="card p-5 text-sm text-slate-500">暂无项目。</div>}
        {outcomeList.map(({ project, outcome }) => (
          <div key={project.id} className="card p-5">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Link className="text-base font-semibold text-teal-700 hover:underline" href={`/projects/${project.id}`}>
                {project.name}
              </Link>
              <StatusBadge status={project.status} />
              <span className="text-xs text-slate-400">{project.slug} · {project.primaryKeyword ?? '—'} · {project.primaryLocale}</span>
              <span className="ml-auto text-xs text-slate-400">更新 {dt(project.updatedAt)}</span>
            </div>
            <OutcomeCard outcome={outcome} compact />
          </div>
        ))}
      </section>

      <section className="card p-5">
        <h2 className="text-base font-semibold">同关键词项目</h2>
        <p className="mt-1 text-xs text-slate-500">
          同一 primary_keyword 的多个项目会归类在这里（同题横评的入口）。重复转换默认会被 API 以 409 DUPLICATE_KEYWORD 拦住，必须显式 allow_duplicate_keyword。
        </p>
        <ul className="mt-2 space-y-1 text-sm">
          {clusters.map(([keyword, list]) => (
            <li key={keyword} className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-slate-500">{keyword}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs ${list.length > 1 ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-500'}`}>
                {list.length} 个项目
              </span>
              {list.map((p) => (
                <Link key={p.id} href={`/projects/${p.id}`} className="text-xs text-teal-700 hover:underline">
                  {p.slug}
                </Link>
              ))}
            </li>
          ))}
          {clusters.length === 0 && <li className="text-slate-400">暂无项目。</li>}
        </ul>
      </section>

      <p className="text-xs text-slate-400">
        指标口径：<code>search_clicks</code>/<code>search_impressions</code>（GSC）、<code>indexed_urls</code>、
        <code>visits</code>/<code>ai_referral_visits</code>（分析）、<code>crawler_hits</code>（dimension.bot）。
        API：<code>POST /api/v1/projects/:id/metrics</code>（JSON 或 CSV）、<code>GET /api/v1/projects/:id/outcome</code>、
        <code>GET /api/v1/growth</code>、<code>GET /api/v1/freshness</code>、<code>GET /api/v1/keyword-clusters</code>。
      </p>
    </div>
  );
}
