import Link from 'next/link';
import type { ReactNode } from 'react';
import LogoutButton from '@/components/LogoutButton';
import NavLinks from '@/components/NavLinks';
import { requireAdminPage } from '@/lib/auth';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdminPage();
  return (
    <div className="min-h-screen bg-[#f4f6fb] text-slate-900 md:flex">
      <aside className="flex w-full flex-col gap-5 bg-[#0f1b2d] px-4 py-5 text-white md:sticky md:top-0 md:h-screen md:w-56 md:shrink-0">
        <Link href="/" className="block px-2">
          <div className="text-sm font-bold tracking-wider text-teal-300">AUTO SITE FACTORY</div>
          <div className="mt-1 text-xs text-slate-400">单运营者 · MVP 控制台</div>
        </Link>
        <NavLinks />
        <div className="mt-auto border-t border-slate-700 pt-3">
          <LogoutButton email={admin.email} />
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="border-b border-slate-200 bg-white/80 px-5 py-2.5 text-xs text-slate-500 md:px-8">
          Worker 命令：<code className="rounded bg-slate-100 px-1">npm run worker:dev</code> · 展示时区 Asia/Taipei · 入库 UTC
        </div>
        <main className="mx-auto w-full max-w-[1200px] px-5 py-6 md:px-8">{children}</main>
      </div>
    </div>
  );
}
