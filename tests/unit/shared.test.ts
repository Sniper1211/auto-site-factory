import { describe, expect, it } from 'vitest';
import {
  SsrfError,
  assertSafeUrl,
  canonicalFor,
  countWords,
  formatTaipei,
  isBlockedIp,
  jaccard,
  normalizeKeyword,
  normalizePageSlug,
  redactString,
  redactValue,
  shingles,
  slugify,
  stableStringify,
} from '@asf/shared';

describe('secret redaction', () => {
  it('redacts bearer tokens, cookies and key patterns', () => {
    const text =
      'Authorization: Bearer abcdefghijklmnop Cookie: session=xyz123456 sk-abcdefghijklmnopqrstuvwxyz ghp_abcdefghijklmnopqrstuvwxyz012345';
    const out = redactString(text);
    expect(out).not.toContain('abcdefghijklmnop');
    expect(out).not.toContain('ghp_');
    expect(out).not.toContain('sk-');
    expect(out).toContain('[REDACTED]');
  });

  it('redacts object keys that look secret', () => {
    const out = redactValue({ apiKey: 'super-secret', nested: { access_token: 'tok', safe: 'hello' } }) as Record<string, any>;
    expect(out.apiKey).toBe('[REDACTED]');
    expect(out.nested.access_token).toBe('[REDACTED]');
    expect(out.nested.safe).toBe('hello');
  });

  it('redacts env style assignments', () => {
    expect(redactString('LLM_API_KEY=abc123 SUPABASE_SERVICE_ROLE_KEY=zzz')).not.toContain('abc123');
  });
});

describe('SSRF guard', () => {
  const bad = [
    'http://localhost/',
    'http://127.0.0.1/',
    'http://127.1/',
    'http://2130706433/',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://10.0.0.1/',
    'http://172.16.0.5/',
    'http://192.168.1.1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://metadata.google.internal/',
    'http://100.64.0.1/',
    'file:///etc/passwd',
    'ftp://example.com/',
    'http://example.local/',
    'http://service.internal/',
    'http://example.com:22/',
  ];
  for (const url of bad) {
    it(`rejects ${url}`, () => {
      expect(() => assertSafeUrl(url)).toThrow(SsrfError);
    });
  }

  it('accepts a normal public https URL', () => {
    expect(assertSafeUrl('https://example.com/a').hostname).toBe('example.com');
  });

  it('rejects credentials embedded in URL', () => {
    expect(() => assertSafeUrl('https://user:pass@example.com/')).toThrow(SsrfError);
  });

  it('blocks private IPv6 and loopback', () => {
    expect(isBlockedIp('::1')).toBe(true);
    expect(isBlockedIp('fc00::1')).toBe(true);
    expect(isBlockedIp('fe80::1')).toBe(true);
    expect(isBlockedIp('2606:4700:4700::1111')).toBe(false);
  });
});

describe('text and URL helpers', () => {
  it('normalizes keywords', () => {
    expect(normalizeKeyword('  Percentage   Calculator!! ')).toBe('percentage calculator');
    expect(normalizeKeyword("What's 10% of 50?")).toBe('whats 10 of 50');
  });
  it('slugifies', () => {
    expect(slugify('Percentage Calculator — Best!')).toBe('percentage-calculator-best');
    expect(slugify('!!!')).toBe('site');
  });
  it('normalizes page slugs with trailing slash', () => {
    expect(normalizePageSlug('about')).toBe('/about/');
    expect(normalizePageSlug('/about')).toBe('/about/');
    expect(normalizePageSlug('/')).toBe('/');
    expect(normalizePageSlug('/Guides/Percentage-Change')).toBe('/guides/percentage-change/');
  });
  it('builds canonical urls', () => {
    expect(canonicalFor('https://example.com/', '/percentage-calculator/')).toBe(
      'https://example.com/percentage-calculator/',
    );
    expect(canonicalFor('https://example.com', '/')).toBe('https://example.com/');
  });
  it('counts words and computes shingle similarity', () => {
    expect(countWords('one two three 四 五')).toBe(5);
    expect(jaccard(shingles('a b c d e f g h', 4), shingles('a b c d e f g h', 4))).toBe(1);
    expect(jaccard(shingles('a b c d e f g h', 4), shingles('x y z q w v u t', 4))).toBe(0);
    expect(jaccard(shingles('a b c d e f g h', 4), shingles('a b c d x y z w', 4))).toBeLessThan(0.3);
  });
  it('stableStringify sorts keys', () => {
    expect(stableStringify({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
  });
  it('formats dates in Asia/Taipei (UTC+8)', () => {
    expect(formatTaipei(new Date('2026-12-18T00:00:00Z'))).toBe('2026-12-18 08:00');
    expect(formatTaipei(new Date('2026-12-18T16:30:00Z'))).toBe('2026-12-19 00:30');
  });
});
