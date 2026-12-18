import { formatTaipei } from '@asf/shared';

export const STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  researching: '研究中',
  scored: '已评分',
  shortlisted: '已入选',
  spec_ready: '规格就绪',
  generating: '生成中',
  auditing: '审计中',
  blocked: '已阻断',
  preview_ready: '待预览验证',
  release_ready: '可发布',
  deployed: '已部署',
  monitoring: '监控中',
  maintenance: '维护中',
  failed: '失败',
  paused: '已暂停',
  archived: '已归档',
};

export const STATUS_TONE: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-700',
  researching: 'bg-sky-50 text-sky-700',
  scored: 'bg-sky-50 text-sky-700',
  shortlisted: 'bg-indigo-50 text-indigo-700',
  spec_ready: 'bg-indigo-50 text-indigo-700',
  generating: 'bg-amber-50 text-amber-700',
  auditing: 'bg-amber-50 text-amber-700',
  blocked: 'bg-red-50 text-red-700',
  preview_ready: 'bg-teal-50 text-teal-700',
  release_ready: 'bg-emerald-50 text-emerald-700',
  deployed: 'bg-emerald-100 text-emerald-800',
  monitoring: 'bg-emerald-50 text-emerald-700',
  maintenance: 'bg-slate-100 text-slate-700',
  failed: 'bg-red-50 text-red-700',
  paused: 'bg-slate-100 text-slate-600',
  archived: 'bg-slate-100 text-slate-500',
};

export const DECISION_LABEL: Record<string, string> = {
  shortlist: '入选',
  hold: '候选池',
  reject: '拒绝',
  insufficient_data: '数据不足',
  pass: '通过',
  pass_with_warnings: '通过（有警告）',
  needs_human_review: '待人审',
  block: '阻断',
};

export const DECISION_TONE: Record<string, string> = {
  shortlist: 'bg-emerald-50 text-emerald-700',
  hold: 'bg-amber-50 text-amber-700',
  reject: 'bg-red-50 text-red-700',
  insufficient_data: 'bg-slate-100 text-slate-600',
  pass: 'bg-emerald-50 text-emerald-700',
  pass_with_warnings: 'bg-teal-50 text-teal-700',
  needs_human_review: 'bg-amber-50 text-amber-700',
  block: 'bg-red-50 text-red-700',
};

export const JOB_STATUS_LABEL: Record<string, string> = {
  queued: '排队中',
  running: '运行中',
  retry_wait: '等待重试',
  succeeded: '成功',
  failed: '失败',
  cancelled: '已取消',
};

export const JOB_TYPE_LABEL: Record<string, string> = {
  discover_keywords: '发现关键词',
  score_opportunity: '机会评分',
  architect_project: '生成 SiteSpec',
  build_project: '建站构建',
  audit_project: '重新审计',
  preview_project: 'Preview 冒烟',
  release_project: '创建 Release PR',
  rollback_project: '回滚',
  health_check: '健康检查',
};

export const AUDIT_TYPE_LABEL: Record<string, string> = {
  seo: 'SEO',
  geo: 'GEO',
  compliance: '合规',
  security: '安全',
  performance: '性能',
  accessibility: '可访问性',
};

export function dt(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return formatTaipei(value);
}

export function shortSha(sha: string | null | undefined): string {
  if (!sha) return '—';
  return sha.length > 12 ? `${sha.slice(0, 12)}…` : sha;
}

export function num(value: unknown, digits = 2): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return n.toLocaleString('en-US', { maximumFractionDigits: digits });
}

export function pct(value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `${Math.round(n)}%`;
}

export function jsonPretty(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
