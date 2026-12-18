import Link from 'next/link';
import { desc, eq } from 'drizzle-orm';
import { getOrCreateDefaultWorkspace, pages as pagesTable, projects } from '@asf/db';
import { getAdminDb } from '@/lib/db';
import { requireAdminPage } from '@/lib/auth';
import { dt } from '@/lib/labels';

export const dynamic = 'force-dynamic';

export default async function ContentPage() {
  await requireAdminPage();
  const db = await getAdminDb();
  const workspace = await getOrCreateDefaultWorkspace(db);
  const rows = await db
    .select({ page: pagesTable, projectName: projects.name, projectSlug: projects.slug })
    .from(pagesTable)
    .innerJoin(projects, eq(pagesTable.projectId, projects.id))
    .where(eq(pagesTable.workspaceId, workspace.id))
    .orderBy(desc(pagesTable.updatedAt))
    .limit(200);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">内容</h1>
        <p className="mt-1 text-sm text-slate-500">
          页面内容数据契约：TDK、canonical、索引策略、目标词、证据、Schema 类型、质量分与审计状态。
        </p>
      </div>
      <div className="card overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>项目</th>
              <th>URL</th>
              <th>类型</th>
              <th>Title</th>
              <th>Description</th>
              <th>H1</th>
              <th>索引</th>
              <th>证据</th>
              <th>质量分</th>
              <th>更新</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ page, projectName, projectSlug }) => (
              <tr key={page.id}>
                <td>
                  <Link className="text-teal-700 hover:underline" href={`/projects/${page.projectId}`}>{projectName}</Link>
                  <div className="font-mono text-xs text-slate-400">{projectSlug}</div>
                </td>
                <td className="font-mono text-xs">{page.slug}</td>
                <td className="text-xs">{page.pageType}</td>
                <td className="max-w-[220px] text-xs">{page.title}</td>
                <td className="max-w-[260px] text-xs text-slate-500">{page.metaDescription}</td>
                <td className="max-w-[160px] text-xs">{page.h1}</td>
                <td className="text-xs">{page.indexingPolicy}</td>
                <td className="text-xs">{page.evidenceIds.length}</td>
                <td className="text-xs">{page.qualityScore ?? '—'}</td>
                <td className="whitespace-nowrap text-xs text-slate-400">{dt(page.updatedAt)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={10} className="p-5 text-slate-400">暂无页面。先在项目中完成 SiteSpec 与构建。</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-400">
        事实主张与证据来自 SiteSpec.claims / evidences，已按项目写入 evidences 表（页面 evidenceIds 存 DB UUID）。内容编辑走 page_versions 表设计（MVP 仅写入 schema，编辑 UI 后续）。
      </p>
    </div>
  );
}
