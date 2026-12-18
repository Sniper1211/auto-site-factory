import Link from 'next/link';
import { desc, eq } from 'drizzle-orm';
import { getOrCreateDefaultWorkspace, projects } from '@asf/db';
import { StatusBadge } from '@/components/Badges';
import { getAdminDb } from '@/lib/db';
import { requireAdminPage } from '@/lib/auth';
import { dt } from '@/lib/labels';

export const dynamic = 'force-dynamic';

export default async function ProjectsPage() {
  await requireAdminPage();
  const db = await getAdminDb();
  const workspace = await getOrCreateDefaultWorkspace(db);
  const rows = await db
    .select()
    .from(projects)
    .where(eq(projects.workspaceId, workspace.id))
    .orderBy(desc(projects.updatedAt));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">网站项目</h1>
        <p className="mt-1 text-sm text-slate-500">
          每个项目一个站点目录（sites/&lt;slug&gt;）和一个状态机；所有状态转换写入 project_events。
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((p) => (
          <Link key={p.id} href={`/projects/${p.id}`} className="card block p-4 transition hover:border-teal-400">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold text-slate-900">{p.name}</div>
                <div className="mt-0.5 font-mono text-xs text-slate-400">{p.slug}</div>
              </div>
              <StatusBadge status={p.status} />
            </div>
            <p className="mt-2 line-clamp-2 text-sm text-slate-600">{p.valueProposition ?? '尚未生成 value proposition'}</p>
            <div className="mt-2 flex flex-wrap gap-x-3 text-xs text-slate-400">
              <span>{p.siteType}</span>
              <span>{p.framework}</span>
              <span>风险 {p.riskProfile}</span>
              <span>更新 {dt(p.updatedAt)}</span>
            </div>
            {p.productionUrl && <div className="mt-1 truncate text-xs text-teal-700">{p.productionUrl}</div>}
          </Link>
        ))}
        {rows.length === 0 && (
          <div className="card p-6 text-sm text-slate-500">
            还没有项目。到 <Link className="text-teal-700 underline" href="/opportunities">机会研究</Link> 评分并转化一个 shortlist 机会。
          </div>
        )}
      </div>
    </div>
  );
}
