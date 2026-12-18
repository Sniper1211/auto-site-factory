import Link from 'next/link';
import { desc, eq } from 'drizzle-orm';
import { audits, getOrCreateDefaultWorkspace, projects } from '@asf/db';
import { DecisionBadge } from '@/components/Badges';
import { getAdminDb } from '@/lib/db';
import { requireAdminPage } from '@/lib/auth';
import { dt, num } from '@/lib/labels';

export const dynamic = 'force-dynamic';

interface ReportShape {
  summary?: string;
  checks?: Array<{ id: string; severity: string; status: string; evidence?: string[] }>;
}

export default async function SeoPage() {
  await requireAdminPage();
  const db = await getAdminDb();
  const workspace = await getOrCreateDefaultWorkspace(db);
  const projectRows = await db.select().from(projects).where(eq(projects.workspaceId, workspace.id)).orderBy(desc(projects.updatedAt));
  const auditRows = await db.select().from(audits).where(eq(audits.workspaceId, workspace.id)).orderBy(desc(audits.createdAt)).limit(600);

  const latest = new Map<string, Record<string, (typeof auditRows)[number]>>();
  for (const row of auditRows) {
    const bucket = latest.get(row.projectId) ?? {};
    if (!bucket[row.auditType]) bucket[row.auditType] = row;
    latest.set(row.projectId, bucket);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">SEO & GEO</h1>
        <p className="mt-1 text-sm text-slate-500">
          三种审计的最近结果：技术 SEO、GEO 内部质量诊断（非外部排名）、合规门禁。任何 high / critical 的 fail 都会阻断发布。
        </p>
      </div>

      {projectRows.map((p) => {
        const bucket = latest.get(p.id) ?? {};
        return (
          <section key={p.id} className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link href={`/projects/${p.id}`} className="text-base font-semibold text-teal-700 hover:underline">{p.name}</Link>
              <span className="text-xs text-slate-400">{p.slug}</span>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              {(['seo', 'geo', 'compliance'] as const).map((type) => {
                const row = bucket[type];
                const report = (row?.report as ReportShape | undefined) ?? undefined;
                const problems = (report?.checks ?? []).filter((c) => c.status === 'fail' || c.status === 'warning');
                return (
                  <div key={type} className="rounded-lg border border-slate-200 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase">{type}</span>
                      {row ? <DecisionBadge decision={row.decision} /> : <span className="text-xs text-slate-400">无</span>}
                    </div>
                    <div className="mt-1 text-2xl font-semibold">{row ? num(row.score) : '—'}<span className="text-xs font-normal text-slate-400"> / 100</span></div>
                    <div className="text-xs text-slate-400">{row ? dt(row.createdAt) : '尚未审计'}</div>
                    {report?.summary && <p className="mt-1 text-xs text-slate-500">{report.summary}</p>}
                    {problems.length > 0 && (
                      <ul className="mt-2 space-y-1 text-xs text-amber-700">
                        {problems.slice(0, 5).map((c) => (
                          <li key={c.id}>{c.severity} · {c.id} · {(c.evidence?.[0] ?? '').slice(0, 100)}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
      {projectRows.length === 0 && <div className="card p-6 text-sm text-slate-500">暂无项目与审计。</div>}
      <p className="text-xs text-slate-400">
        说明：GEO 评分仅用于内部内容准备度；不承诺任何搜索或 AI 引用结果。Google 官方指南并未要求生成式搜索专属 schema。
      </p>
    </div>
  );
}
