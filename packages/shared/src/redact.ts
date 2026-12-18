/**
 * Secret redaction. Every log line, persisted error string and exported report
 * must go through these helpers. Never log raw Authorization / Cookie / *_KEY.
 */

const SENSITIVE_KEY_RE =
  /(secret|token|password|passwd|credential|authorization|cookie|api[_-]?key|private[_-]?key|service[_-]?role)/i;

const KNOWN_TOKEN_PATTERNS: Array<[RegExp, string]> = [
  [/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}\b/g, '[REDACTED_KEY]'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, '[REDACTED_GITHUB_TOKEN]'],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, '[REDACTED_GITHUB_TOKEN]'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_JWT]'],
  [/\b(sb[a-z]?_[A-Za-z0-9_-]{20,})\b/g, '[REDACTED_TOKEN]'],
  [/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED_AWS_KEY]'],
];

export function redactString(input: string): string {
  let out = input;
  out = out.replace(
    /(authorization|cookie|set-cookie)\s*[:=]\s*[^\n\r]+/gi,
    (_m, name: string) => `${name}: [REDACTED]`,
  );
  out = out.replace(/(\bbearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[REDACTED]');
  out = out.replace(
    /("?(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|secret)"?\s*[:=]\s*"?)([^"',\s;}]+)/gi,
    '$1[REDACTED]',
  );
  out = out.replace(
    /((?:^|\s)[A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD)[A-Z0-9_]*\s*=\s*)([^\s]+)/g,
    '$1[REDACTED]',
  );
  for (const [re, replacement] of KNOWN_TOKEN_PATTERNS) out = out.replace(re, replacement);
  return out;
}

export function redactValue<T>(value: T, depth = 0): T {
  if (depth > 8) return '[TRUNCATED]' as unknown as T;
  if (typeof value === 'string') return redactString(value) as unknown as T;
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SENSITIVE_KEY_RE.test(key) ? '[REDACTED]' : redactValue(val, depth + 1);
    }
    return out as T;
  }
  return value;
}

/** Recursively delete credential-shaped keys (used before persisting provider responses). */
export function stripSecrets(value: unknown): unknown {
  return redactValue(value);
}

export function safeError(error: unknown): { name: string; message: string } {
  if (error instanceof Error) {
    return { name: error.name, message: redactString(error.message) };
  }
  return { name: 'Error', message: redactString(String(error)) };
}

/** Short SHA-256 helper usable in both Node and web contexts. */
export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
