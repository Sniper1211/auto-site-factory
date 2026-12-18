import Link from 'next/link';
import { notFound } from 'next/navigation';
import { desc, eq } from 'drizzle-orm';
import { opportunities, keywords as keywordsTable, getOrCreateDefaultWorkspace, projects } from '@asf/db';
import { slugify } from '@asf/shared';
import ConvertForm from '@/components/ConvertForm';
import { DecisionBadge, ScoreBar } from '@/components/Badges';
import { getAdminDb } from '@/lib/db';
import { requireAdminPage } from '@/lib/auth';
import { dt, num } from '@/lib/labels';

export const dynamic = 'force-dynamic';

const SUBSCORE_LABELS: Array<[string, string]> = [
  ['demand', 'Demand 需求 (20%)'],
  ['competitionEase', 'CompetitionEase 竞争容易度 (20%)'],
  ['monetization', 'Monetization 变现 (25%)'],
  ['differentiation', 'Differentiation 差异化 (20%)'],
  ['geoPotential', 'GEOPotential (10%)'],
  ['costEfficiency', 'CostEfficiency 成本效率 (5%)'],
];

export default async function OpportunityDetailPage({ params }: { params: Promise<{ keywordId: string }> }) {
  await requireAdminPage();
  const { keywordId } = await params;
  const db = await getAdminDb();
  const workspace = await getOrCreateDefaultWorkspace(db);

  const [keyword] = await db.select().from(keywordsTable).where(eq(keywordsTable.id, keywordId)).limit(1);
  if (!keyword || keyword.workspaceId !== workspace.id) notFound();

  const history = await db
    .select()
    .from(opportunities)
    .where(eq(opportunities.keywordId, keyword.id))
    .orderBy(desc(opportunities.evaluatedAt));
  const latest = history[0];
  const linkedProject = latest?.createdProjectId
    ? (await db.select().from(projects).where(eq(projects.id, latest.createdProjectId)).limit(1))[0]
    : undefined;

  const snapshot = (keyword.serpSnapshot ?? {}) as Record<string, unknown>;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Link href="/opportunities" className="hover:underline">机会研究</Link>
        <span>/</span>
        <span className="text-slate-700">{keyword.keyword}</span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{keyword.keyword}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {keyword.locale} · {keyword.country} · 意图 {keyword.intent ?? '未知'} · 数据来源 {keyword.provider ?? '—'} ·{' '}
            {keyword.metricsAsOf ?? '无指标日期'}
          </p>
        </div>
        {latest && <DecisionBadge decision={latest.decision} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2">
          <h2 className="text-base font-semibold">机会评分</h2>
          {!latest ? (
            <p className="mt-2 text-sm text-slate-500">尚未评分。返回列表点击“评分”。</p>
          ) : (
            <>
              <div className="mt-2 flex items-baseline gap-3">
                <span className="text-4xl font-semibold">{num(latest.score)}</span>
                <span className="text-xs text-slate-400">/ 100</span>
                <DecisionBadge decision={latest.decision} />
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {SUBSCORE_LABELS.map(([key, label]) => (
                  <ScoreBar key={key} label={label} value={Number((latest.subscores as Record<string, unknown>)[key] ?? 0)} />
                ))}
              </div>
              <p className="mt-3 rounded-md bg-slate-50 p-3 text-sm text-slate-600">{latest.rationale}</p>
              <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
                <div>
                  <span className="font-semibold">business_model：</span>
                  {JSON.stringify(latest.businessModel)}
                </div>
                <div>
                  <span className="font-semibold">缺失数据：</span>
                  {JSON.stringify(latest.missingData)}
                </div>
                <div>
                  <span className="font-semibold">risk_flags：</span>
                  {JSON.stringify(latest.riskFlags)}
                </div>
                <div>
                  <span className="font-semibold">评分时间：</span>
                  {dt(latest.evaluatedAt)}
                </div>
              </div>
            </>
          )}
        </section>

        <section className="card p-5">
          <h2 className="text-base font-semibold">关键词指标</h2>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <dt className="text-slate-500">月搜索量</dt>
            <dd className="text-right font-semibold">{keyword.volume === null ? '缺失' : num(keyword.volume)}</dd>
            <dt className="text-slate-500">难度 KD</dt>
            <dd className="text-right font-semibold">{keyword.difficulty === null ? '缺失' : num(keyword.difficulty)}</dd>
            <dt className="text-slate-500">CPC</dt>
            <dd className="text-right font-semibold">{keyword.cpc === null ? '缺失' : `$${num(keyword.cpc, 2)}`}</dd>
            <dt className="text-slate-500">confidence</dt>
            <dd className="text-right font-semibold">{num(keyword.confidence)}</dd>
            <dt className="text-slate-500">指标日期</dt>
            <dd className="text-right">{keyword.metricsAsOf ?? '—'}</dd>
          </dl>
          {snapshot.differentiation_notes ? (
            <p className="mt-3 text-xs text-slate-600">
              <span className="font-semibold">差异化备注：</span>
              {String(snapshot.differentiation_notes)}
            </p>
          ) : null}
          {snapshot.business_model ? (
            <p className="mt-1 text-xs text-slate-600">
              <span className="font-semibold">变现信号：</span>
              {JSON.stringify(snapshot.business_model)}
            </p>
          ) : null}
        </section>
      </div>

      {latest?.decision === 'shortlist' && latest.missingData.length === 0 && !latest.createdProjectId && (
        <section className="card p-5">
          <h2 className="text-base font-semibold">转为项目</h2>
          <p className="mb-3 mt-1 text-xs text-slate-500">
            仅 shortlist 且缺失数据为空的 opportunity 才能转换；服务端会复核并检查 slug 冲突。
          </p>
          <ConvertForm
            opportunityId={latest.id}
            defaultSlug={slugify(keyword.keyword)}
            defaultReason={`Score ${latest.score}; complete keyword metrics and a working-tool differentiation path.`}
            defaultSiteType={/calculator|calculate|percentage|convert/i.test(keyword.keyword) ? 'calculator' : 'tool'}
            operatorName={process.env.OPERATOR_NAME ?? ''}
            operatorContactUrl={process.env.OPERATOR_CONTACT_URL ?? ''}
          />
        </section>
      )}

      {linkedProject && (
        <section className="card p-5">
          <h2 className="text-base font-semibold">已转换为项目</h2>
          <Link className="mt-1 inline-block text-teal-700 hover:underline" href={`/projects/${linkedProject.id}`}>
            {linkedProject.name}（{linkedProject.slug}）→
          </Link>
        </section>
      )}

      {latest && latest.decision !== 'shortlist' && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          当前决定为 {latest.decision}：不会自动进入建站。缺少核心数据（搜索量 / 竞争度 / 商业路径）时需补充数据后重新评分。
        </p>
      )}

      <section className="card p-5">
        <h2 className="text-base font-semibold">评分历史</h2>
        <table className="table-base mt-2">
          <thead>
            <tr><th>时间</th><th>分数</th><th>决定</th><th>缺失</th></tr>
          </thead>
          <tbody>
            {history.map((h) => (
              <tr key={h.id}>
                <td>{dt(h.evaluatedAt)}</td>
                <td>{num(h.score)}</td>
                <td><DecisionBadge decision={h.decision} /></td>
                <td className="text-xs">{JSON.stringify(h.missingData)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
