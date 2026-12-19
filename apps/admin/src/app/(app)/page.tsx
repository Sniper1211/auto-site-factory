import Link from 'next/link';
import { desc, eq } from 'drizzle-orm';
import {
  agentRuns,
  audits,
  deployments,
  jobs,
  opportunities,
  projects,
  getOrCreateDefaultWorkspace,
  keywords as keywordsTable,
} from '@asf/db';
import { JobStatusBadge, StatusBadge } from '@/components/Badges';
import { getAdminDb } from '@/lib/db';
import { requireAdminPage } from '@/lib/auth';
import { dt, num, shortSha, STATUS_LABEL } from '@/lib/labels';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  await requireAdminPage();
  const db = await getAdminDb();
  const workspace = await getOrCreateDefaultWorkspace(db);

  const [projectRows, jobRows, oppRows, auditRows, depRows, runRows, keywordRows] = await Promise.all([
    db.select().from(projects).where(eq(projects.workspaceId, workspace.id)).orderBy(desc(projects.createdAt)),
    db.select().from(jobs).where(eq(jobs.workspaceId, workspace.id)).orderBy(desc(jobs.createdAt)).limit(200),
    db.select().from(opportunities).where(eq(opportunities.workspaceId, workspace.id)).orderBy(desc(opportunities.evaluatedAt)).limit(200),
    db.select().from(audits).where(eq(audits.workspaceId, workspace.id)).orderBy(desc(audits.createdAt)).limit(200),
    db.select().from(deployments).where(eq(deployments.workspaceId, workspace.id)).orderBy(desc(deployments.createdAt)).limit(10),
    db.select().from(agentRuns).where(eq(agentRuns.workspaceId, workspace.id)),
    db.select().from(keywordsTable).where(eq(keywordsTable.workspaceId, workspace.id)),
  ]);

  const finishedJobs = jobRows.filter((j) => ['succeeded', 'failed'].includes(j.status));
  const successRate = finishedJobs.length
    ? Math.round((finishedJobs.filter((j) => j.status === 'succeeded').length / finishedJobs.length) * 100)
    : null;
  const cost = runRows.reduce((sum, r) => sum + Number(r.estimatedCost ?? 0), 0);

  const byStatus = new Map<string, number>();
  for (const p of projectRows) byStatus.set(p.status, (byStatus.get(p.status) ?? 0) + 1);

  const decisionCounts = new Map<string, number>();
  for (const o of oppRows) decisionCounts.set(o.decision, (decisionCounts.get(o.decision) ?? 0) + 1);

  const alerts = [
    ...projectRows.filter((p) => p.status === 'blocked').map((p) => ({ kind: '项目被阻断', text: `${p.name}（${p.slug}）`, href: `/projects/${p.id}` })),
    ...jobRows.filter((j) => j.status === 'failed').slice(0, 3).map((j) => ({ kind: '任务失败', text: `${j.type} · ${j.errorCode ?? ''}`, href: '/automation' })),
  ];

  const cards = [
    { label: '网站项目', value: projectRows.length, sub: `可发布/已部署 ${projectRows.filter((p) => ['release_ready', 'deployed', 'monitoring', 'maintenance'].includes(p.status)).length}` },
    { label: '关键词', value: keywordRows.length, sub: `机会评估 ${oppRows.length} 条` },
    { label: '已入选机会', value: decisionCounts.get('shortlist') ?? 0, sub: `数据不足 ${decisionCounts.get('insufficient_data') ?? 0} · 拒绝 ${decisionCounts.get('reject') ?? 0}` },
    { label: '任务成功率', value: successRate === null ? '—' : `${successRate}%`, sub: `${finishedJobs.length} 个已完成任务` },
    { label: '估算模型成本', value: `$${num(cost, 4)}`, sub: `Agent Runs ${runRows.length} 次` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">总览</h1>
          <p className="mt-1 text-sm text-slate-500">从关键词机会到可发布网站的质量门禁流水线。</p>
        </div>
        <Link href="/opportunities" className="btn btn-primary">
          新建机会研究 →
        </Link>
      </div>

      <details className="card border-teal-200 bg-teal-50 p-5" open>
        <summary className="cursor-pointer text-base font-semibold text-teal-900">
          第一次用？按这四步走（点这里可以收起）
        </summary>
        <ol className="mt-3 grid gap-2 text-sm md:grid-cols-4">
          <li className="rounded-lg bg-white p-3">
            <div className="text-xs font-semibold text-teal-700">第 1 步</div>
            <Link href="/opportunities" className="font-semibold text-teal-900 hover:underline">去「机会研究」选词 →</Link>
            <p className="mt-1 text-xs text-slate-500">看已有 6 个样例词，或在下方粘 CSV 导入新词，然后点「评分」。</p>
          </li>
          <li className="rounded-lg bg-white p-3">
            <div className="text-xs font-semibold text-teal-700">第 2 步</div>
            <Link href="/opportunities" className="font-semibold text-teal-900 hover:underline">点入选的词 → 转为项目 →</Link>
            <p className="mt-1 text-xs text-slate-500">只有「入选 / shortlist」且数据完整的词才能转。项目建好会出现在「网站项目」。</p>
          </li>
          <li className="rounded-lg bg-white p-3">
            <div className="text-xs font-semibold text-teal-700">第 3 步</div>
            <Link href="/projects" className="font-semibold text-teal-900 hover:underline">打开项目 → 点「开始构建」→</Link>
            <p className="mt-1 text-xs text-slate-500">系统自动生成站点、审计、跑 E2E；全通过状态变成 release_ready。</p>
          </li>
          <li className="rounded-lg bg-white p-3">
            <div className="text-xs font-semibold text-teal-700">第 4 步</div>
            <Link href="/growth" className="font-semibold text-teal-900 hover:underline">去「增长」看上线结果 →</Link>
            <p className="mt-1 text-xs text-slate-500">发布后把 GSC / 分析 / 爬虫数据粘进去；没数据会显示「未接入」。</p>
          </li>
        </ol>
        <p className="mt-3 text-xs text-slate-600">
          ⚠️ 点了按钮但任务一直排队？这个后台只负责排队，真正干活的是另一个 <strong>Worker</strong> 进程——没有它，按钮不会真正执行。
          线上后台的 Worker 没有部署；要完整走一遍，请在项目目录开一个终端运行 <code>npm run worker:dev</code>（本地用 <code>npm run dev</code> 开后台）。
          <Link href="/help" className="ml-1 font-semibold text-teal-800 underline">看完整使用说明 →</Link>
        </p>
      </details>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((c) => (
          <div key={c.label} className="card p-4">
            <div className="text-xs text-slate-500">{c.label}</div>
            <div className="mt-1 text-2xl font-semibold">{c.value}</div>
            <div className="mt-1 text-xs text-slate-400">{c.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="card p-5 lg:col-span-3">
          <h2 className="text-base font-semibold">最近项目</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>项目</th>
                  <th>状态</th>
                  <th>类型</th>
                  <th>更新</th>
                </tr>
              </thead>
              <tbody>
                {projectRows.slice(0, 6).map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link className="font-medium text-teal-700 hover:underline" href={`/projects/${p.id}`}>
                        {p.name}
                      </Link>
                      <div className="text-xs text-slate-400">{p.slug}</div>
                    </td>
                    <td>
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="text-slate-500">{p.siteType}</td>
                    <td className="whitespace-nowrap text-slate-500">{dt(p.updatedAt)}</td>
                  </tr>
                ))}
                {projectRows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="text-slate-400">还没有项目。先到“机会研究”导入关键词并评分。</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card p-5 lg:col-span-2">
          <h2 className="text-base font-semibold">项目阶段分布</h2>
          <div className="mt-3 space-y-2">
            {[...byStatus.entries()].map(([status, count]) => (
              <div key={status} className="flex items-center gap-2 text-sm">
                <span className="w-24 text-xs text-slate-500">{STATUS_LABEL[status] ?? status}</span>
                <div className="h-2 flex-1 overflow-hidden rounded bg-slate-100">
                  <div className="h-full rounded bg-teal-600" style={{ width: `${(count / Math.max(1, projectRows.length)) * 100}%` }} />
                </div>
                <span className="w-6 text-right text-xs font-semibold">{count}</span>
              </div>
            ))}
            {projectRows.length === 0 && <p className="text-sm text-slate-400">暂无数据</p>}
          </div>
          <h2 className="mt-5 text-base font-semibold">告警</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {alerts.slice(0, 5).map((a, i) => (
              <li key={i}>
                <Link className="text-red-700 hover:underline" href={a.href}>
                  [{a.kind}] {a.text}
                </Link>
              </li>
            ))}
            {alerts.length === 0 && <li className="text-slate-400">当前无阻断或失败告警。</li>}
          </ul>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">最近任务</h2>
            <Link href="/automation" className="text-xs text-teal-700 hover:underline">全部自动化 →</Link>
          </div>
          <table className="table-base mt-3">
            <thead>
              <tr><th>类型</th><th>状态</th><th>尝试</th><th>创建</th></tr>
            </thead>
            <tbody>
              {jobRows.slice(0, 7).map((j) => (
                <tr key={j.id}>
                  <td className="font-mono text-xs">{j.type}</td>
                  <td><JobStatusBadge status={j.status} /></td>
                  <td>{j.attempts}/{j.maxAttempts}</td>
                  <td className="whitespace-nowrap text-slate-500">{dt(j.createdAt)}</td>
                </tr>
              ))}
              {jobRows.length === 0 && <tr><td colSpan={4} className="text-slate-400">暂无任务</td></tr>}
            </tbody>
          </table>
        </section>

        <section className="card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">最近部署</h2>
            <Link href="/seo" className="text-xs text-teal-700 hover:underline">审计概览 →</Link>
          </div>
          <table className="table-base mt-3">
            <thead>
              <tr><th>项目</th><th>环境</th><th>状态</th><th>Commit</th><th>时间</th></tr>
            </thead>
            <tbody>
              {depRows.slice(0, 6).map((d) => (
                <tr key={d.id}>
                  <td className="font-mono text-xs">{d.projectId.slice(0, 8)}</td>
                  <td>{d.environment}</td>
                  <td>{d.status}</td>
                  <td className="font-mono text-xs">{shortSha(d.commitSha)}</td>
                  <td className="whitespace-nowrap text-slate-500">{dt(d.createdAt)}</td>
                </tr>
              ))}
              {depRows.length === 0 && <tr><td colSpan={5} className="text-slate-400">暂无部署记录</td></tr>}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-400">
            共 {auditRows.length} 条审计记录；最近一次审计：
            {auditRows[0] ? `${auditRows[0].auditType} · ${auditRows[0].decision} · ${dt(auditRows[0].createdAt)}` : '—'}
          </p>
        </section>
      </div>
    </div>
  );
}
