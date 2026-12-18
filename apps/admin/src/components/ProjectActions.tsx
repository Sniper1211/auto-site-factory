'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

interface Props {
  projectId: string;
  status: string;
  gateAllowed: boolean;
  gateBlockers: string[];
  releasePrUrl?: string | null;
}

export default function ProjectActions({ projectId, status, gateAllowed, gateBlockers, releasePrUrl }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [approval, setApproval] = useState('');
  const [rollbackReason, setRollbackReason] = useState('');

  async function run(action: string, body: Record<string, unknown> = {}) {
    setPending(action);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/${action}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as any;
      if (!res.ok) throw new Error(data?.error?.message ?? `请求失败 (HTTP ${res.status})`);
      setMessage(
        data?.job_id
          ? `任务已入队：${String(data.job_id).slice(0, 8)}…（worker 会在数秒内领取）`
          : '操作已提交',
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '请求失败');
    } finally {
      setPending(null);
    }
  }

  const canBuild = ['spec_ready', 'blocked', 'failed', 'preview_ready'].includes(status);
  const canAudit = ['spec_ready', 'blocked', 'preview_ready', 'release_ready'].includes(status);
  const canPreview = ['preview_ready', 'release_ready'].includes(status);
  const canRelease = status === 'release_ready';
  const canPause = !['paused', 'archived'].includes(status);
  const canRollback = ['deployed', 'monitoring', 'maintenance'].includes(status);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {canBuild && (
          <button className="btn btn-primary" disabled={pending !== null} onClick={() => run('build', { build_version: 'mvp-1', include_content: true, create_preview: true, requested_by: 'admin' })}>
            {pending === 'build' ? '入队中…' : status === 'spec_ready' ? '开始构建' : '重新构建'}
          </button>
        )}
        {canAudit && (
          <button className="btn" disabled={pending !== null} onClick={() => run('audit', { requested_by: 'admin' })}>
            {pending === 'audit' ? '入队中…' : '重新审计'}
          </button>
        )}
        {canPreview && (
          <button className="btn" disabled={pending !== null} onClick={() => run('preview', { create_preview: true })}>
            {pending === 'preview' ? '入队中…' : '运行 Preview 冒烟'}
          </button>
        )}
        {status === 'paused' ? (
          <button className="btn" disabled={pending !== null} onClick={() => run('resume', {})}>
            恢复项目
          </button>
        ) : (
          canPause && (
            <button className="btn" disabled={pending !== null} onClick={() => run('pause', { reason: '管理员手动暂停' })}>
              暂停
            </button>
          )
        )}
      </div>

      {canRelease && (
        <div className="rounded-lg border border-slate-200 p-3">
          <p className="text-sm font-medium">发布（创建 GitHub PR，合并仍由管理员在 GitHub 完成）</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              className="input max-w-md"
              placeholder="审批说明 / human approval reason（可选，≥10 字符）"
              value={approval}
              onChange={(e) => setApproval(e.target.value)}
            />
            <button
              className="btn btn-primary"
              disabled={pending !== null}
              onClick={() => {
                if (!gateAllowed) {
                  setError(`发布门禁未通过：${gateBlockers.join(', ') || '未知'}`);
                  return;
                }
                const body: Record<string, unknown> = { create_github_pr: true };
                if (approval.trim().length >= 10) body.approval_reason = approval.trim();
                void run('release', body);
              }}
            >
              {pending === 'release' ? '入队中…' : '通过门禁并创建 Release PR'}
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            门禁：{gateAllowed ? '✅ 当前全部通过' : `⛔ ${gateBlockers.join(', ') || '未评估'}`}
          </p>
          {releasePrUrl && (
            <p className="mt-1 text-xs">
              Release PR：<a className="text-teal-700 underline" href={releasePrUrl} target="_blank" rel="noreferrer">{releasePrUrl}</a>
            </p>
          )}
        </div>
      )}

      {canRollback && (
        <div className="rounded-lg border border-slate-200 p-3">
          <p className="text-sm font-medium">回滚到上一个健康部署</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              className="input max-w-md"
              placeholder="回滚原因（必填，≥5 字符）"
              value={rollbackReason}
              onChange={(e) => setRollbackReason(e.target.value)}
            />
            <button
              className="btn btn-danger"
              disabled={pending !== null || rollbackReason.trim().length < 5}
              onClick={() => run('rollback', { reason: rollbackReason.trim() })}
            >
              {pending === 'rollback' ? '入队中…' : '回滚'}
            </button>
          </div>
        </div>
      )}

      {message && <p className="rounded-md bg-teal-50 px-3 py-2 text-sm text-teal-800">{message}</p>}
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {(status === 'generating' || status === 'auditing') && (
        <p className="text-xs text-slate-500">流水线正在执行中，请稍后刷新本页查看结果。</p>
      )}
    </div>
  );
}
