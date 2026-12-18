/**
 * SSRF guard for any outbound URL supplied by users, models or third-party data.
 * Rejects non-HTTP(S), localhost, private / link-local / metadata ranges and
 * hostnames that resolve to those ranges (including after redirects).
 */
import dns from 'node:dns/promises';
import net from 'node:net';

export class SsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfError';
  }
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
  'kubernetes.default',
]);

function blockedIPv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts as [number, number, number, number];
  if (a === 0) return true; // "this" network
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true; // cloud metadata & link-local
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true; // doc/test
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && parts[2] === 100) return true;
  if (a === 203 && b === 0 && parts[2] === 113) return true;
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function blockedIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true;
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice('::ffff:'.length);
    if (net.isIP(mapped) === 4) return blockedIPv4(mapped);
    // ::ffff:7f00:1 style
    const hex = mapped.replace(/^0+/, '');
    if (/^[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(lower.slice('::ffff:'.length))) {
      const [a, b] = lower.slice('::ffff:'.length).split(':');
      return (
        blockedIPv4(
          `${parseInt(a!, 16) >> 8}.${parseInt(a!, 16) & 255}.${parseInt(b!, 16) >> 8}.${parseInt(b!, 16) & 255}`,
        ) || hex.length === 0
      );
    }
    return true;
  }
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // unique local
  if (/^fe[89ab]/.test(lower)) return true; // link-local
  if (lower.startsWith('ff')) return true; // multicast
  if (lower.startsWith('64:ff9b:')) return true; // NAT64
  if (lower.startsWith('2001:db8:')) return true; // documentation
  if (lower.startsWith('2002:')) return true; // 6to4
  return false;
}

export function isBlockedIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return blockedIPv4(ip);
  if (family === 6) return blockedIPv6(ip);
  return true;
}

/** Static (no DNS) validation. Throws SsrfError if unsafe. */
export function assertSafeUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SsrfError('Invalid URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SsrfError(`Blocked protocol: ${url.protocol}`);
  }
  if (url.username || url.password) throw new SsrfError('URL credentials are not allowed');
  const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (!hostname) throw new SsrfError('Missing hostname');
  if (BLOCKED_HOSTNAMES.has(hostname)) throw new SsrfError(`Blocked hostname: ${hostname}`);
  if (hostname.endsWith('.local') || hostname.endsWith('.internal') || hostname.endsWith('.localhost')) {
    throw new SsrfError(`Blocked internal hostname: ${hostname}`);
  }
  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) throw new SsrfError(`Blocked IP: ${hostname}`);
  }
  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  if (![80, 443, 8080, 8443].includes(port)) {
    throw new SsrfError(`Blocked port: ${port}`);
  }
  return url;
}

/** Full validation: static checks + DNS resolution checks (all answers must be public). */
export async function assertSafeFetchUrl(raw: string): Promise<URL> {
  const url = assertSafeUrl(raw);
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(hostname)) return url;
  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new SsrfError(`DNS lookup failed: ${hostname}`);
  }
  if (!records.length) throw new SsrfError(`No DNS records: ${hostname}`);
  for (const record of records) {
    if (isBlockedIp(record.address)) throw new SsrfError(`Host resolves to blocked IP: ${record.address}`);
  }
  return url;
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  userAgent?: string;
}

/**
 * Fetch with SSRF-safe redirect handling and response-size cap.
 * The caller still must treat the response body as untrusted data.
 */
export async function safeFetch(raw: string, opts: SafeFetchOptions = {}): Promise<Response> {
  const timeoutMs = opts.timeoutMs ?? 15000;
  const maxBytes = opts.maxBytes ?? 2_000_000;
  const maxRedirects = opts.maxRedirects ?? 4;
  let current = await assertSafeFetchUrl(raw);
  for (let i = 0; i <= maxRedirects; i += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'user-agent': opts.userAgent ?? 'AutoSiteFactory/0.1 (+https://github.com/Sniper1211/auto-site-factory)' },
      });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get('location');
        if (!loc) throw new SsrfError('Redirect without Location header');
        current = await assertSafeFetchUrl(new URL(loc, current).toString());
        continue;
      }
      const len = Number(res.headers.get('content-length') ?? 0);
      if (len && len > maxBytes) throw new SsrfError(`Response too large: ${len}`);
      return res;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new SsrfError('Too many redirects');
}

export async function safeFetchText(raw: string, opts: SafeFetchOptions = {}): Promise<string> {
  const res = await safeFetch(raw, opts);
  const text = await res.text();
  if (text.length > (opts.maxBytes ?? 2_000_000)) throw new SsrfError('Response too large');
  return text;
}
