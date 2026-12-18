import Link from 'next/link';
import { desc, eq } from 'drizzle-orm';
import {
  getOrCreateDefaultWorkspace,
  keywords as keywordsTable,
  opportunities,
  projects,
} from '@asf/db';
import ActionButton from '@/components/ActionButton';
import ImportPanel from '@/components/ImportPanel';
import { DecisionBadge, ScoreBar } from '@/components/Badges';
import { getAdminDb } from '@/lib/db';
import { requireAdminPage } from '@/lib/auth';
import { dt, num } from '@/lib/labels';

export const dynamic = 'force-dynamic';

export default async function OpportunitiesPage() {
  await requireAdminPage();
  const db = await getAdminDb();
  const workspace = await getOrCreateDefaultWorkspace(db);

  const kws = await db
    .select()
    .from(keywordsTable)
    .where(eq(keywordsTable.workspaceId, workspace.id))
    .orderBy(desc(keywordsTable.createdAt));
  const projectRows = await db.select().from(projects).where(eq(projects.workspaceId, workspace.id));

  const rows: Array<{ kw: (typeof kws)[number]; opp: typeof opportunities.$inferSelect | undefined }> = [];
  for (const kw of kws) {
    const [opp] = await db
      .select()
      .from(opportunities)
      .where(eq(opportunities.keywordId, kw.id))
      .orderBy(desc(opportunities.evaluatedAt))
      .limit(1);
    rows.push({ kw, opp });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">机会研究</h1>
        <p className="mt-1 text-sm text-slate-500">
          关键词 → 指标 → 机会评分（权重：需求 20%、竞争容易度 20%、变现 25%、差异化 20%、GEO 10%、成本效率 5%）。
          缺少核心数据一律 <code>insufficient_data</code>，不自动入选。
        </p>
      </div>

      <ImportPanel />

      <section className="card overflow-x-auto p-0">
        <table className="table-base">
          <thead>
            <tr>
              <th>关键词</th>
              <th>月搜索量</th>
              <th>难度</th>
              <th>CPC</th>
              <th>意图</th>
              <th>评分 / 决定</th>
              <th>数据来源</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ kw, opp }) => (
              <tr key={kw.id}>
                <td>
                  <Link className="font-medium text-teal-700 hover:underline" href={`/opportunities/${kw.id}`}>
                    {kw.keyword}
                  </Link>
                  <div className="text-xs text-slate-400">{kw.locale} · {kw.country}</div>
                </td>
                <td>{kw.volume === null ? <span className="text-slate-400">缺失</span> : num(kw.volume)}</td>
                <td>{kw.difficulty === null ? <span className="text-slate-400">缺失</span> : num(kw.difficulty)}</td>
                <td>{kw.cpc === null ? <span className="text-slate-400">缺失</span> : `$${num(kw.cpc, 2)}`}</td>
                <td className="text-xs text-slate-500">{kw.intent ?? '—'}</td>
                <td>
                  {opp ? (
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold">{num(opp.score)}</span>
                        <DecisionBadge decision={opp.decision} />
                      </div>
                      <div className="w-28">
                        <ScoreBar label="" value={Number(opp.score ?? 0)} />
                      </div>
                    </div>
                  ) : (
                    <DecisionBadge decision={null} />
                  )}
                </td>
                <td className="text-xs text-slate-500">
                  {kw.provider ?? '—'}
                  <div>{kw.metricsAsOf ?? '—'}</div>
                </td>
                <td>
                  <div className="flex flex-col gap-1">
                    <ActionButton
                      className="btn"
                      endpoint={`/api/v1/opportunities/${opp?.id ?? kw.id}/score`}
                      body={{}}
                    >
                      {opp ? '重新评分' : '评分'}
                    </ActionButton>
                    {opp?.createdProjectId && projectRows.find((p) => p.id === opp.createdProjectId) && (
                      <Link className="text-xs text-teal-700 hover:underline" href={`/projects/${opp.createdProjectId}`}>
                        查看项目 →
                      </Link>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="p-5 text-sm text-slate-400">
                  没有关键词。用上方表单导入 CSV，或粘贴种子词启动发现任务。
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      <p className="text-xs text-slate-400">
        数据时间按 provider 的 metrics_as_of 记录（{dt(new Date())} 查看）。演示 CSV 的 provider 为 sample-fixture，属于合成测试数据。
      </p>
    </div>
  );
}
