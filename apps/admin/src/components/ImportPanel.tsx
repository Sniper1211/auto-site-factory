'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function ImportPanel() {
  const router = useRouter();
  const [csv, setCsv] = useState('');
  const [seeds, setSeeds] = useState('');
  const [locale, setLocale] = useState('en-US');
  const [country, setCountry] = useState('US');
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  async function post(kind: string, body: unknown) {
    setPending(kind);
    setMessage(null);
    try {
      const res = await fetch(kind === 'csv' ? '/api/v1/opportunities/import' : '/api/v1/opportunities/discover', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as any;
      if (!res.ok) throw new Error(data?.error?.message ?? `请求失败 (HTTP ${res.status})`);
      setMessage(
        kind === 'csv'
          ? `导入完成：新增 ${data.imported_count} 条，跳过重复 ${data.skipped_count} 条，错误 ${data.error_count} 条。`
          : `关键词发现任务已入队（job ${String(data.job_id).slice(0, 8)}…）。请在“自动化”页查看进度。`,
      );
      setCsv('');
      setSeeds('');
      router.refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '请求失败');
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="card p-5">
      <h2 className="text-base font-semibold">导入关键词</h2>
      <p className="mt-1 text-xs text-muted-foreground text-slate-500">
        CSV 表头示例：keyword,locale,country,intent,volume,cpc,difficulty,provider,provider_record_id,metrics_as_of,confidence,business_model,differentiation_notes
        。缺失 volume / difficulty / business_model 的行会被评为 insufficient_data。
      </p>
      <div className="mt-3 grid gap-3 md:grid-cols-[1fr_150px_120px]">
        <textarea
          className="input min-h-[110px] font-mono text-xs"
          placeholder="粘贴 CSV 内容…"
          value={csv}
          onChange={(e) => setCsv(e.target.value)}
        />
        <div className="space-y-2">
          <div>
            <label className="label" htmlFor="import-locale">
              语言
            </label>
            <input id="import-locale" className="input" value={locale} onChange={(e) => setLocale(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="import-country">
              国家
            </label>
            <input id="import-country" className="input" value={country} onChange={(e) => setCountry(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className="btn btn-primary justify-center"
            disabled={pending !== null || csv.trim().length === 0}
            onClick={() => post('csv', { format: 'csv', csv, locale, country })}
          >
            {pending === 'csv' ? '导入中…' : '导入 CSV'}
          </button>
        </div>
      </div>

      <div className="mt-4 border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold">或只给种子词，启动关键词发现任务</h3>
        <div className="mt-2 flex flex-col gap-2 md:flex-row">
          <input
            className="input"
            placeholder="例如：percentage calculator, unit converter"
            value={seeds}
            onChange={(e) => setSeeds(e.target.value)}
          />
          <button
            type="button"
            className="btn"
            disabled={pending !== null || seeds.trim().length === 0}
            onClick={() =>
              post('discover', {
                seed_keywords: seeds
                  .split(/[\n,]+/)
                  .map((x) => x.trim())
                  .filter(Boolean),
                locale,
                country,
                max_suggestions: 60,
                source_policy: 'approved_providers_only',
              })
            }
          >
            {pending === 'discover' ? '入队中…' : '启动发现'}
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          未配置付费关键词数据源时，未接入指标的发现结果会以空指标入库——不会自动入选。
        </p>
      </div>

      {message && (
        <p role="status" className="mt-3 rounded-md bg-teal-50 px-3 py-2 text-sm text-teal-800">
          {message}
        </p>
      )}
    </section>
  );
}
