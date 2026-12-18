'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

const SAMPLE_HEADER = 'metric_source,metric_name,metric_date,value,unit,dimension';
const SAMPLE_ROWS = [
  'gsc,search_clicks,2026-12-18,42,clicks,',
  'gsc,search_impressions,2026-12-18,1200,impressions,',
  'gsc,indexed_urls,2026-12-18,18,urls,',
  'analytics,visits,2026-12-18,95,visits,',
  'analytics,ai_referral_visits,2026-12-18,3,visits,',
  'crawler_logs,crawler_hits,2026-12-18,120,hits,"{""bot"":""Googlebot""}"',
].join('\n');

export default function MetricsImportPanel({ projects }: { projects: Array<{ id: string; name: string; slug: string }> }) {
  const router = useRouter();
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const [csv, setCsv] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/metrics`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ format: 'csv', csv }),
      });
      const data = (await res.json()) as any;
      if (!res.ok) throw new Error(data?.error?.message ?? `请求失败 (${res.status})`);
      setMessage(`已导入/更新 ${data.imported} 行（日期 ${data.dates?.join(', ')}）。`);
      setCsv('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入失败');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="card p-5">
      <h2 className="text-base font-semibold">导入发布后指标（手工 / CSV）</h2>
      <p className="mt-1 text-xs text-slate-500">
        只填真实数据；没有的数据请不要编。列：<code>metric_source,metric_name,metric_date,value,unit,dimension</code>。
        可用 metric_name：<code>indexed_urls</code>、<code>search_clicks</code>、<code>search_impressions</code>、
        <code>visits</code>、<code>ai_referral_visits</code>、<code>crawler_hits</code>（dimension 里带 <code>bot</code>）。
        同一来源/指标/维度/日期重复导入会覆盖而不是重复。
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-[260px_1fr]">
        <div>
          <label className="label" htmlFor="metrics-project">
            项目
          </label>
          <select id="metrics-project" className="input" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}（{p.slug}）
              </option>
            ))}
          </select>
          <details className="mt-2 text-xs text-slate-500">
            <summary className="cursor-pointer">示例格式（占位，不是真实数据）</summary>
            <pre className="mt-1 overflow-x-auto rounded bg-slate-50 p-2">{`${SAMPLE_HEADER}\n${SAMPLE_ROWS}`}</pre>
          </details>
        </div>
        <div>
          <label className="label" htmlFor="metrics-csv">
            CSV
          </label>
          <textarea
            id="metrics-csv"
            className="input min-h-[125px] font-mono text-xs"
            placeholder={`${SAMPLE_HEADER}\n...粘贴你导出的真实数据...`}
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
          />
          <button className="btn btn-primary mt-2" disabled={pending || csv.trim().length === 0 || !projectId} onClick={submit}>
            {pending ? '导入中…' : '导入 / 更新指标'}
          </button>
        </div>
      </div>
      {message && <p className="mt-2 rounded bg-teal-50 px-3 py-2 text-sm text-teal-800">{message}</p>}
      {error && (
        <p role="alert" className="mt-2 rounded bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
