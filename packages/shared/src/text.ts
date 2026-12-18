/** Normalization helpers shared by keyword handling, slugs and content checks. */

export function normalizeKeyword(keyword: string): string {
  return keyword
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}\s+-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugify(input: string): string {
  const base = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  return base.slice(0, 60) || 'site';
}

export function isSafeSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 60;
}

const SITE_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function assertSiteSlug(slug: string): string {
  if (!SITE_SLUG_RE.test(slug) || slug.length > 60) {
    throw new Error(`Invalid site slug: ${slug}`);
  }
  return slug;
}

/** The one place that resolves user-supplied site slug to an absolute directory. */
export function siteDirectory(root: string, slug: string): string {
  assertSiteSlug(slug);
  return `${root}/sites/${slug}`;
}

export function normalizePageSlug(slug: string): string {
  let s = slug.trim().toLowerCase();
  if (!s.startsWith('/')) s = `/${s}`;
  s = s.replace(/\/{2,}/g, '/');
  if (s.length > 1) s = s.replace(/\/+$/, '');
  return s || '/';
}

export function canonicalFor(baseUrl: string, pageSlug: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  const slug = normalizePageSlug(pageSlug);
  return `${base}${slug === '/' ? '/' : slug}`;
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function countWords(text: string): number {
  const cleaned = text.replace(/<[^>]+>/g, ' ');
  const latin = cleaned.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) ?? [];
  const cjk = cleaned.match(/[\u4e00-\u9fff]/g) ?? [];
  return latin.length + cjk.length;
}

/** Crude but deterministic n-gram shingles used for duplicate-content checks. */
export function shingles(text: string, n = 8): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/<[^>]+>/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const out = new Set<string>();
  if (words.length < n) {
    if (words.length) out.add(words.join(' '));
    return out;
  }
  for (let i = 0; i + n <= words.length; i += 1) out.add(words.slice(i, i + n).join(' '));
  return out;
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) if (b.has(item)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

/** JSON stringify with recursively sorted object keys (stable hashing). */
export function stableStringify(value: unknown): string {
  const sort = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(sort);
    if (input && typeof input === 'object') {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(input as Record<string, unknown>).sort()) {
        out[key] = sort((input as Record<string, unknown>)[key]);
      }
      return out;
    }
    return input;
  };
  return JSON.stringify(sort(value));
}
