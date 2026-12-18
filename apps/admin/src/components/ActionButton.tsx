'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';

interface ActionButtonProps {
  children: ReactNode;
  endpoint: string;
  body?: unknown;
  method?: 'POST' | 'PATCH';
  className?: string;
  confirmText?: string;
  disabled?: boolean;
  onSuccess?: 'refresh' | 'none';
}

export default function ActionButton({
  children,
  endpoint,
  body,
  method = 'POST',
  className = 'btn',
  confirmText,
  disabled,
  onSuccess = 'refresh',
}: ActionButtonProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (confirmText && !window.confirm(confirmText)) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch(endpoint, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) throw new Error(data.error?.message ?? `请求失败 (HTTP ${res.status})`);
      if (onSuccess === 'refresh') router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '请求失败');
    } finally {
      setPending(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button type="button" className={className} disabled={pending || disabled} onClick={run}>
        {pending ? '处理中…' : children}
      </button>
      {error && (
        <span role="alert" className="max-w-xs text-xs text-red-600">
          {error}
        </span>
      )}
    </span>
  );
}
