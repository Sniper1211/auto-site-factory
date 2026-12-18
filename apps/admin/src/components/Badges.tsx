import { DECISION_LABEL, DECISION_TONE, STATUS_LABEL, STATUS_TONE, JOB_STATUS_LABEL } from '@/lib/labels';

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_TONE[status] ?? 'bg-slate-100 text-slate-700'}`}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function DecisionBadge({ decision }: { decision: string | null | undefined }) {
  if (!decision) return <span className="text-xs text-slate-400">未评分</span>;
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${DECISION_TONE[decision] ?? 'bg-slate-100 text-slate-700'}`}>
      {DECISION_LABEL[decision] ?? decision}
    </span>
  );
}

export function ScoreBar({ label, value }: { label: string; value: number | string | null | undefined }) {
  const n = Math.max(0, Math.min(100, Number(value ?? 0)));
  return (
    <div>
      <div className="flex justify-between text-xs text-slate-600">
        <span>{label}</span>
        <span className="font-semibold">{Number.isFinite(n) ? n.toFixed(0) : '—'}</span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-teal-600" style={{ width: `${n}%` }} />
      </div>
    </div>
  );
}

export function JobStatusBadge({ status }: { status: string }) {
  const tone =
    status === 'succeeded'
      ? 'bg-emerald-50 text-emerald-700'
      : status === 'failed'
        ? 'bg-red-50 text-red-700'
        : status === 'running'
          ? 'bg-amber-50 text-amber-700'
          : status === 'retry_wait'
            ? 'bg-orange-50 text-orange-700'
            : 'bg-slate-100 text-slate-600';
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>
      {JOB_STATUS_LABEL[status] ?? status}
    </span>
  );
}
