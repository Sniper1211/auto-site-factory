'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

interface Props {
  opportunityId: string;
  defaultSlug: string;
  defaultReason: string;
  defaultSiteType: string;
  operatorName: string;
  operatorContactUrl: string;
}

export default function ConvertForm({
  opportunityId,
  defaultSlug,
  defaultReason,
  defaultSiteType,
  operatorName,
  operatorContactUrl,
}: Props) {
  const router = useRouter();
  const [slug, setSlug] = useState(defaultSlug);
  const [siteType, setSiteType] = useState(defaultSiteType === 'tool' || defaultSiteType === 'calculator' ? defaultSiteType : 'calculator');
  const [reason, setReason] = useState(defaultReason);
  const [opName, setOpName] = useState(operatorName);
  const [opContact, setOpContact] = useState(operatorContactUrl);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/opportunities/${opportunityId}/convert`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          site_type: siteType,
          framework: 'astro',
          project_slug: slug,
          approval_reason: reason,
          operator_name: opName,
          operator_contact_url: opContact,
        }),
      });
      const data = (await res.json()) as any;
      if (!res.ok) throw new Error(data?.error?.message ?? `请求失败 (HTTP ${res.status})`);
      router.push(`/projects/${data.project_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '转换失败');
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label className="label" htmlFor="convert-slug">
            项目 slug
          </label>
          <input id="convert-slug" className="input" value={slug} onChange={(e) => setSlug(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="convert-site-type">
            站点类型
          </label>
          <select id="convert-site-type" className="input" value={siteType} onChange={(e) => setSiteType(e.target.value)}>
            <option value="calculator">calculator</option>
            <option value="tool">tool</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="convert-operator">
            运营主体（必填）
          </label>
          <input id="convert-operator" className="input" value={opName} onChange={(e) => setOpName(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="convert-contact">
            公开联系 URL（必填）
          </label>
          <input id="convert-contact" className="input" value={opContact} onChange={(e) => setOpContact(e.target.value)} required />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="convert-reason">
          审批理由（必填，≥10 字符）
        </label>
        <textarea
          id="convert-reason"
          className="input min-h-[70px]"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
        />
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? '转换中…' : '通过门槛，转为项目'}
      </button>
      <p className="text-xs text-slate-500">
        服务端会重新核验 score、核心数据完整性、风险标记与 slug 唯一性；客户端传入的理由不作为权限依据。
      </p>
    </form>
  );
}
