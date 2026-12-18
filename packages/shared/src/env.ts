/** Small env helpers. Values are never logged. */

export function envString(name: string, fallback?: string): string | undefined {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return raw;
}

export function requireEnv(name: string): string {
  const raw = process.env[name];
  if (!raw) throw new Error(`Missing required environment variable: ${name}`);
  return raw;
}

export function envNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export function envBool(name: string, fallback = false): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(raw.toLowerCase());
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}
