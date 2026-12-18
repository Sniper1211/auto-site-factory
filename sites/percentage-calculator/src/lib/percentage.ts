/** Pure arithmetic used by the calculator UI and by the unit tests. */

export function roundTo(value: number, decimals = 6): number {
  if (!Number.isFinite(value)) return value;
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/** X% of Y */
export function percentOf(percent: number, value: number): number {
  return roundTo((percent * value) / 100);
}

/** X is what percent of Y? Returns null when the whole is zero (undefined). */
export function whatPercent(part: number, whole: number): number | null {
  if (whole === 0) return null;
  return roundTo((part / whole) * 100);
}

/**
 * Percentage change from `from` to `to`. Returns null when `from` is zero.
 * The absolute starting value is used as the base so a change from -100 to -50
 * reads as +50%, not -50%.
 */
export function percentChange(from: number, to: number): number | null {
  if (from === 0) return null;
  return roundTo(((to - from) / Math.abs(from)) * 100);
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }).format(value);
}
