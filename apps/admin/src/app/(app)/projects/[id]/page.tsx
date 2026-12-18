import Link from 'next/link';
import { notFound } from 'next/navigation';
import { desc, eq } from 'drizzle-orm';
import {
  agentRuns,
  audits,
  deployments,
  getOrCreateDefaultWorkspace,
  jobs,
  pages as pagesTable,
  projectEvents,
  projects,
} from '@asf/db';
import { computeProjectOutcome, evaluateProjectReleaseGate } from '@asf/workflow';
import { DecisionBadge, JobStatusBadge, StatusBadge } from '@/components/Badges';
import OutcomeCard from '@/components/OutcomeCard';
import ProjectActions from '@/components/ProjectActions';
import { getAdminDb } from '@/lib/db';
import { requireAdminPage } from '@/lib/auth';
import { dt, num, shortSha } from '@/lib/labels';

export const dynamic = 'force-dynamic';

const SEVERITY_TONE: Record<string, string> = {
  critical: 'text-red-700',
  high: 'text-red-600',
  medium: 'text-amber-700',
  low: 'text-slate-500',
  info: 'text-slate-500',
};

interface ReportCheck {
  id: string;
  title?: string;
  severity: string;
  status: string;
  evidence: string[];
  remediation?: string;
}

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  const db = await getAdminDb();
  const workspace = await getOrCreateDefaultWorkspace(db);
  const [project] = await db.select().from(projects).where(eq(projects.id, id)).limit(1);
  if (!project || project.workspaceId !== workspace.id) notFound();

  const [pageRows, auditRows, depRows, eventRows, jobRows, runRows] = await Promise.all([
    db.select().from(pagesTable).where(eq(pagesTable.projectId, id)).orderBy(pagesTable.slug),
    db.select().from(audits).where(eq(audits.projectId, id)).orderBy(desc(audits.createdAt)).limit(20),
    db.select().from(deployments).where(eq(deployments.projectId, id)).orderBy(desc(deployments.createdAt)).limit(20),
    db.select().from(projectEvents).where(eq(projectEvents.projectId, id)).orderBy(desc(projectEvents.createdAt)).limit(30),
    db.select().from(jobs).where(eq(jobs.projectId, id)).orderBy(desc(jobs.createdAt)).limit(20),
    db.select().from(agentRuns).where(eq(agentRuns.projectId, id)).orderBy(desc(agentRuns.createdAt)).limit(20),
  ]);

  const brief = (project.brief ?? {}) as Record<string, any>;
  const spec = brief.spec as { pages?: unknown[]; features?: Array<{ name: string }>; claims?: unknown[]; evidences?: unknown[] } | undefined;
  const build = (brief.build ?? {}) as Record<string, any>;
  const e2e = (brief.e2e ?? {}) as Record<string, any>;
  const blockers = (brief.blockers ?? []) as string[];
  const release = (brief.release ?? null) as { pr_url?: string } | null;

  let gate: { allowed: boolean; blockers: string[]; checks?: Array<{ code: string; passed: boolean; detail?: string }> } | null;
  try {
    const evaluation = await evaluateProjectReleaseGate(db, id);
    gate = { allowed: evaluation.gate.allowed, blockers: evaluation.gate.blockers, checks: evaluation.gate.checks };
  } catch {
    gate = null;
  }

  let outcome: Awaited<ReturnType<typeof computeProjectOutcome>> | null = null;
  try {
    outcome = await computeProjectOutcome(db, project);
  } catch {
    outcome = null;
  }

  const latestByType: Record<string, (typeof auditRows)[number] | undefined> = {};
  for (const type of ['seo', 'geo', 'compliance']) latestByType[type] = auditRows.find((a) => a.auditType === type);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Link href="/projects" className="hover:underline">网站项目</Link>
        <span>/</span>
        <span className="text-slate-700">{project.name}</span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold">{project.name}</h1>
            <StatusBadge status={project.status} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            <code>{project.slug}</code> · {project.siteType} · {project.framework} · {project.primaryLocale} ·{' '}
            {project.targetCountries.join(', ') || '—'} · 风险 {project.riskProfile}
          </p>
          <p className="mt-2 max-w-3xl text-sm text-slate-700">{project.valueProposition ?? '—'}</p>
          {brief.site_url && (
            <a className="mt-1 inline-block text-xs text-teal-700 hover:underline" href={brief.site_url} target="_blank" rel="noreferrer">
              {brief.site_url}
            </a>
          )}
        </div>
        <div className="text-right text-xs text-slate-400">
          <div>创建 {dt(project.createdAt)}</div>
          <div>更新 {dt(project.updatedAt)}</div>
          <div>ID <code>{project.id.slice(0, 8)}</code></div>
        </div>
      </div>

      {blockers.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <span className="font-semibold">当前阻断：</span>
          {blockers.join(' · ')}
        </div>
      )}

      <section className="card p-5">
        <h2 className="mb-3 text-base font-semibold">操作</h2>
        <ProjectActions
          projectId={project.id}
          status={project.status}
          gateAllowed={gate?.allowed ?? false}
          gateBlockers={gate?.blockers ?? []}
          releasePrUrl={release?.pr_url ?? null}
        />
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <div className="text-xs text-slate-500">构建</div>
          <div className="mt-1 text-lg font-semibold">{build.success ? '✅ 通过' : build.success === false ? '⛔ 失败' : '—'}</div>
          <div className="mt-1 text-xs text-slate-400">
            {build.build_version ?? '—'} · {build.finished_at ? dt(build.finished_at) : '—'}
          </div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">Preview E2E</div>
          <div className="mt-1 text-lg font-semibold">{e2e.passed ? '✅ 通过' : e2e.passed === false ? '⛔ 失败' : '—'}</div>
          <div className="mt-1 text-xs text-slate-400">{e2e.executed_at ? dt(e2e.executed_at) : '尚未执行'}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">SEO 分数</div>
          <div className="mt-1 text-lg font-semibold">{latestByType.seo ? num(latestByType.seo.score) : '—'}</div>
          <div className="mt-1 text-xs text-slate-400">{latestByType.seo ? <DecisionBadge decision={latestByType.seo.decision} /> : '尚无审计'}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-slate-500">发布门禁</div>
          <div className="mt-1 text-lg font-semibold">{gate ? (gate.allowed ? '✅ 允许' : '⛔ 阻断') : '—'}</div>
          <div className="mt-1 text-xs text-slate-400">{gate && gate.blockers.length ? gate.blockers.slice(0, 3).join(', ') : '全部通过'}</div>
        </div>
      </div>

      <section className="card p-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-base font-semibold">上线结果（Live Outcome）</h2>
          <Link href="/growth" className="text-xs text-teal-700 hover:underline">进入增长看板 / 导入指标 →</Link>
        </div>
        {outcome ? <OutcomeCard outcome={outcome} compact /> : <p className="text-sm text-slate-400">无法计算上线结果。</p>}
      </section>

      {gate && !gate.allowed && (
        <details className="card p-4 text-sm" open={Boolean(gate.blockers.length)}>
          <summary className="cursor-pointer font-semibold">发布门禁明细（{gate.blockers.length} 个 blocker）</summary>
          <ul className="mt-2 space-y-1">
            {(gate.checks ?? []).map((c) => (
              <li key={c.code} className={c.passed ? 'text-slate-500' : 'text-red-700'}>
                {c.passed ? '✅' : '⛔'} {c.code} {c.detail ? `— ${c.detail}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}

      <section className="card p-5">
        <h2 className="text-base font-semibold">页面与 TDK</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>URL</th>
                <th>类型</th>
                <th>Title</th>
                <th>H1</th>
                <th>Canonical</th>
                <th>Schema</th>
                <th>审计</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((p) => (
                <tr key={p.id}>
                  <td className="font-mono text-xs">{p.slug}</td>
                  <td className="text-xs">{p.pageType}</td>
                  <td className="max-w-[240px] text-xs">{p.title} <span className="text-slate-400">({p.title?.length ?? 0})</span></td>
                  <td className="max-w-[140px] text-xs">{p.h1}</td>
                  <td className="max-w-[220px] truncate font-mono text-xs">{p.canonicalUrl}</td>
                  <td className="text-xs text-slate-500">{p.schemaTypes.join(', ') || '—'}</td>
                  <td className="text-xs">{p.auditStatus}</td>
                </tr>
              ))}
              {pageRows.length === 0 && <tr><td colSpan={7} className="text-slate-400">尚未生成页面（等待 architect / build）</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-base font-semibold">最新审计</h2>
        <div className="mt-3 grid gap-3 lg:grid-cols-3">
          {(['seo', 'geo', 'compliance'] as const).map((type) => {
            const row = latestByType[type];
            const report = (row?.report ?? null) as { checks?: ReportCheck[]; summary?: string } | null;
            const checks = report?.checks ?? [];
            const problems = checks.filter((c) => c.status === 'fail' || c.status === 'warning');
            return (
              <div key={type} className="rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold uppercase">{type}</div>
                  {row ? <DecisionBadge decision={row.decision} /> : <span className="text-xs text-slate-400">无</span>}
                </div>
                {row && (
                  <>
                    <div className="mt-1 text-2xl font-semibold">{num(row.score)} <span className="text-xs font-normal text-slate-400">/ 100</span></div>
                    <div className="text-xs text-slate-400">{dt(row.createdAt)} · {row.rulesetVersion}</div>
                  </>
                )}
                {report?.summary && <p className="mt-2 text-xs text-slate-500">{report.summary}</p>}
                {problems.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs">
                    {problems.slice(0, 4).map((c) => (
                      <li key={c.id} className={SEVERITY_TONE[c.severity] ?? 'text-slate-600'}>
                        [{c.severity}] {c.id} {c.evidence?.[0]?.slice(0, 120)}
                      </li>
                    ))}
                  </ul>
                )}
                {checks.length > 0 && (
                  <details className="mt-2 text-xs">
                    <summary className="cursor-pointer text-slate-500">全部 {checks.length} 项检查</summary>
                    <ul className="mt-1 space-y-1">
                      {checks.map((c) => (
                        <li key={c.id} className={c.status === 'pass' ? 'text-slate-400' : SEVERITY_TONE[c.severity]}>
                          {c.status === 'pass' ? '✓' : c.status === 'warning' ? '⚠' : '✗'} {c.id} {c.title ?? ''}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="text-base font-semibold">部署记录</h2>
          <table className="table-base mt-2">
            <thead><tr><th>环境</th><th>Provider</th><th>状态</th><th>Commit</th><th>URL</th><th>时间</th></tr></thead>
            <tbody>
              {depRows.map((d) => (
                <tr key={d.id}>
                  <td>{d.environment}</td>
                  <td className="text-xs">{d.provider}</td>
                  <td>{d.status}</td>
                  <td className="font-mono text-xs">{shortSha(d.commitSha)}</td>
                  <td className="max-w-[160px] truncate text-xs">{d.deploymentUrl ?? '—'}</td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{dt(d.createdAt)}</td>
                </tr>
              ))}
              {depRows.length === 0 && <tr><td colSpan={6} className="text-slate-400">暂无部署</td></tr>}
            </tbody>
          </table>
        </section>

        <section className="card p-5">
          <h2 className="text-base font-semibold">状态机事件</h2>
          <ul className="mt-2 max-h-72 space-y-2 overflow-auto text-xs">
            {eventRows.map((e) => (
              <li key={e.id} className="border-l-2 border-slate-200 pl-2">
                <div className="font-mono text-slate-400">{dt(e.createdAt)} · {e.actorType} · {e.eventType}</div>
                <div>
                  {e.fromStatus ? <><code>{e.fromStatus}</code> → </> : null}
                  {e.toStatus ? <code>{e.toStatus}</code> : null} {e.message ? `· ${e.message}` : ''}
                </div>
              </li>
            ))}
            {eventRows.length === 0 && <li className="text-slate-400">暂无事件</li>}
          </ul>
        </section>
      </div>

      <section className="card p-5">
        <h2 className="text-base font-semibold">任务与 Agent 运行</h2>
        <table className="table-base mt-2">
          <thead><tr><th>类型</th><th>状态</th><th>尝试</th><th>错误</th><th>创建</th></tr></thead>
          <tbody>
            {jobRows.map((j) => (
              <tr key={j.id}>
                <td className="font-mono text-xs">{j.type}</td>
                <td><JobStatusBadge status={j.status} /></td>
                <td>{j.attempts}/{j.maxAttempts}</td>
                <td className="max-w-[300px] truncate text-xs text-red-600">{j.errorCode ?? ''} {j.errorMessage ?? ''}</td>
                <td className="whitespace-nowrap text-xs text-slate-500">{dt(j.createdAt)}</td>
              </tr>
            ))}
            {jobRows.length === 0 && <tr><td colSpan={5} className="text-slate-400">暂无任务</td></tr>}
          </tbody>
        </table>
        <table className="table-base mt-4">
          <thead><tr><th>Agent</th><th>Provider / Model</th><th>Prompt</th><th>状态</th><th>耗时</th></tr></thead>
          <tbody>
            {runRows.map((r) => (
              <tr key={r.id}>
                <td className="text-xs">{r.agentName}</td>
                <td className="text-xs">{r.modelProvider} / {r.modelName}</td>
                <td className="text-xs">{r.promptId}@{r.promptVersion}</td>
                <td className="text-xs">{r.status} {r.outputValid ? '✓' : ''}</td>
                <td className="text-xs">{r.durationMs ?? 0} ms</td>
              </tr>
            ))}
            {runRows.length === 0 && <tr><td colSpan={5} className="text-slate-400">暂无 Agent 运行</td></tr>}
          </tbody>
        </table>
      </section>

      {spec && (
        <details className="card p-5 text-sm">
          <summary className="cursor-pointer font-semibold">SiteSpec 摘要（{spec.pages?.length ?? 0} 页 · {spec.features?.length ?? 0} 功能）</summary>
          <pre className="mt-2 max-h-96 overflow-auto rounded-md bg-slate-50 p-3 text-xs">{JSON.stringify(spec, null, 2)}</pre>
        </details>
      )}
    </div>
  );
}
