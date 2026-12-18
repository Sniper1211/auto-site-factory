'use client';

import { useState } from 'react';

export default function LogoutButton({ email }: { email: string }) {
  const [pending, setPending] = useState(false);
  return (
    <div className="flex items-center gap-3 text-xs text-slate-400">
      <span title="当前管理员">{email}</span>
      <button
        type="button"
        disabled={pending}
        className="rounded border border-slate-600 px-2 py-1 hover:border-slate-400 hover:text-white disabled:opacity-50"
        onClick={async () => {
          setPending(true);
          await fetch('/api/v1/auth/logout', { method: 'POST' });
          window.location.href = '/login';
        }}
      >
        退出
      </button>
    </div>
  );
}
