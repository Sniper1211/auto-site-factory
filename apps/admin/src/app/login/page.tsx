import { redirect } from 'next/navigation';
import LoginForm from '@/components/LoginForm';
import { getAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const admin = await getAdmin();
  if (admin) redirect('/');
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-900 p-4">
      <div className="card w-full max-w-sm p-6">
        <div className="mb-5">
          <div className="text-xs font-semibold tracking-widest text-teal-700">AUTO SITE FACTORY</div>
          <h1 className="mt-1 text-xl font-semibold">管理员登录</h1>
          <p className="mt-1 text-xs text-slate-500">
            单管理员 MVP。未配置账号时请先在 .env.local 设置 ADMIN_EMAIL / ADMIN_PASSWORD。
          </p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
