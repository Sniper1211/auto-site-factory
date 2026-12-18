import { desc, eq } from 'drizzle-orm';
import { agentRuns, getOrCreateDefaultWorkspace, jobs } from '@asf/db';
import ActionButton from '@/components/ActionButton';
import { JobStatusBadge } from '@/components/Badges';
import { getAdminDb } from '@/lib/db';
import { requireAdminPage } from '@/lib/auth';
import { dt, JOB_TYPE_LABEL, num } from '@/lib/labels';

export const dynamic = 'force-dynamic';

export default async function AutomationPage() {
  await requireAdminPage();
  const db = await getAdminDb();
  const workspace = await getOrCreateDefaultWorkspace(db);
  const [jobRows, runRows] = await Promise.all([
    db.select().from(jobs).where(eq(jobs.workspaceId, workspace.id)).orderBy(desc(jobs.createdAt)).limit(100),
    db.select().from(agentRuns).where(eq(agentRuns.workspaceId, workspace.id)).orderBy(desc(agentRuns.createdAt)).limit(100),
  ]);
  const totalCost = runRows.reduce((sum, r) => sum + Number(r.estimatedCost ?? 0), 0);
  const counts = new Map<string, number>();
  for (const j of jobRows) counts.set(j.status, (counts.get(j.status) ?? 0) + 1);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">自动化</h1>
        <p className="mt-1 text-sm text-slate-500">
          Job 队列使用 PostgreSQL <code>FOR UPDATE SKIP LOCKED</code> + 90s lease + heartbeat。Worker 是独立 Node 进程：<code>npm run worker:dev</code>；
          也可用 <code>npm run worker:once</code> 跑一轮。
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {['queued', 'running', 'retry_wait', 'succeeded', 'failed', 'cancelled'].map((s) => (
          <div key={s} className="card p-3">
            <div className="text-xs text-slate-500">{s}</div>
            <div className="mt-1 text-xl font-semibold">{counts.get(s) ?? 0}</div>
          </div>
        ))}
      </div>

      <section className="card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">任务队列</h2>
          <span className="text-xs text-slate-400">最近 100 条</span>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>类型</th>
                <th>状态</th>
                <th>尝试</th>
                <th>项目</th>
                <th>错误</th>
                <th>创建</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {jobRows.map((j) => (
                <tr key={j.id}>
                  <td className="text-xs">
                    <div className="font-mono">{j.type}</div>
                    <div className="text-slate-400">{JOB_TYPE_LABEL[j.type] ?? ''}</div>
                  </td>
                  <td><JobStatusBadge status={j.status} /></td>
                  <td className="text-xs">{j.attempts}/{j.maxAttempts}</td>
                  <td className="text-xs">{j.projectId ? j.projectId.slice(0, 8) : '—'}</td>
                  <td className="max-w-[260px] text-xs text-red-600">
                    {j.errorCode ? `${j.errorCode}: ` : ''}
                    {j.errorMessage ? j.errorMessage.slice(0, 140) : ''}
                  </td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{dt(j.createdAt)}</td>
                  <td>
                    {['queued', 'retry_wait'].includes(j.status) && (
                      <ActionButton className="btn" endpoint={`/api/v1/jobs/${j.id}/cancel`} method="POST" body={{}}>
                        取消
                      </ActionButton>
                    )}
                    {j.status === 'failed' && (
                      <ActionButton className="btn" endpoint={`/api/v1/jobs/${j.id}/retry`} method="POST" body={{}}>
                        重试
                      </ActionButton>
                    )}
                  </td>
                </tr>
              ))}
              {jobRows.length === 0 && <tr><td colSpan={7} className="text-slate-400">暂无任务</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Agent Runs</h2>
          <span className="text-xs text-slate-400">估算成本 ${num(totalCost, 4)} · prompt 版本全部留痕</span>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Agent</th>
                <th>Provider / Model</th>
                <th>Prompt</th>
                <th>校验</th>
                <th>Tokens</th>
                <th>耗时</th>
                <th>时间</th>
              </tr>
            </thead>
            <tbody>
              {runRows.map((r) => (
                <tr key={r.id}>
                  <td className="text-xs">{r.agentName}</td>
                  <td className="text-xs">{r.modelProvider}<div className="text-slate-400">{r.modelName}</div></td>
                  <td className="text-xs">{r.promptId}@{r.promptVersion}</td>
                  <td className="text-xs">
                    {r.status} {r.outputValid ? '✓' : '✗'}
                  </td>
                  <td className="text-xs">{r.inputTokens ?? '—'} / {r.outputTokens ?? '—'}</td>
                  <td className="text-xs">{r.durationMs ?? '—'} ms</td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{dt(r.createdAt)}</td>
                </tr>
              ))}
              {runRows.length === 0 && <tr><td colSpan={7} className="text-slate-400">暂无 Agent 运行</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          未配置 LLM_API_KEY 时使用 MockLLMProvider（model_provider=mock，输出为确定性规则结果，不是真实模型输出）；site-architect 的 blueprint 记录为 internal-blueprint。
        </p>
      </section>
    </div>
  );
}
