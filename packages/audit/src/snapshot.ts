import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { countWords } from '@asf/shared';

export interface SnapshotAnchor {
  href: string;
  text: string;
  rel: string;
}

export interface SnapshotImage {
  src: string;
  alt: string | null;
}

export interface SnapshotJsonLd {
  raw: string;
  parsed: unknown | null;
  parseError: string | null;
}

export interface SnapshotPage {
  urlPath: string;
  file: string;
  html: string;
  title: string | null;
  metaDescription: string | null;
  h1: string[];
  h2: string[];
  headings: string[];
  canonical: string | null;
  robotsMeta: string | null;
  lang: string | null;
  viewport: string | null;
  anchors: SnapshotAnchor[];
  images: SnapshotImage[];
  jsonLd: SnapshotJsonLd[];
  mainText: string;
  wordCount: number;
  paragraphCount: number;
  formCount: number;
  inputCount: number;
  detailsCount: number;
  timeCount: number;
  isNoindex: boolean;
  is404: boolean;
  og: Record<string, string>;
}

export interface SiteSnapshot {
  siteDir: string;
  distDir: string;
  baseUrl: string;
  pages: SnapshotPage[];
  notFoundPage: SnapshotPage | null;
  sitemapUrls: string[];
  sitemapXml: string | null;
  robotsTxt: string | null;
  llmsTxt: string | null;
  distFiles: string[];
  externalResources: string[];
  missingLocalResources: string[];
  pagesWithForms: number;
}

export interface HttpProbeResult {
  statuses: Record<string, number>;
  notFoundStatus: number;
  notFoundNoindex: boolean;
  probedAt: string;
}

async function walk(dir: string, prefix = ''): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await walk(path.join(dir, entry.name), rel)));
    else out.push(rel);
  }
  return out.sort();
}

function fileToUrlPath(rel: string): string {
  if (rel === 'index.html') return '/';
  if (rel === '404.html') return '/404.html';
  if (rel.endsWith('/index.html')) {
    const p = `/${rel.slice(0, -'index.html'.length)}`;
    return p === '/' ? '/' : p.replace(/\/$/, '');
  }
  return `/${rel}`;
}

function textOf($: cheerio.CheerioAPI, selector: string): string | null {
  const el = $(selector).first();
  if (!el.length) return null;
  const text = el.text().replace(/\s+/g, ' ').trim();
  return text || null;
}

export function parsePageHtml(
  urlPath: string,
  file: string,
  html: string,
): SnapshotPage {
  const $ = cheerio.load(html);
  const h1 = $('h1')
    .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
    .get()
    .filter(Boolean);
  const h2 = $('h2')
    .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
    .get()
    .filter(Boolean);
  const headingEls = $('h1, h2, h3').map((_, el) => $(el).text().replace(/\s+/g, ' ').trim()).get().filter(Boolean);
  const main = $('main').length ? $('main') : $('body');
  const mainText = main.text().replace(/\s+/g, ' ').trim();
  const robotsMeta = $('meta[name="robots"]').attr('content')?.trim().toLowerCase() ?? null;

  const anchors: SnapshotAnchor[] = [];
  $('a[href]').each((_, el) => {
    anchors.push({
      href: $(el).attr('href') ?? '',
      text: $(el).text().replace(/\s+/g, ' ').trim(),
      rel: $(el).attr('rel') ?? '',
    });
  });

  const images: SnapshotImage[] = [];
  $('img').each((_, el) => {
    images.push({
      src: $(el).attr('src') ?? '',
      alt: $(el).attr('alt') ?? null,
    });
  });

  const jsonLd: SnapshotJsonLd[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).text();
    try {
      jsonLd.push({ raw, parsed: JSON.parse(raw), parseError: null });
    } catch (error) {
      jsonLd.push({ raw, parsed: null, parseError: error instanceof Error ? error.message : 'invalid JSON' });
    }
  });

  const og: Record<string, string> = {};
  $('meta[property^="og:"]').each((_, el) => {
    const property = $(el).attr('property');
    const content = $(el).attr('content');
    if (property && content) og[property] = content;
  });

  return {
    urlPath,
    file,
    html,
    title: textOf($, 'title'),
    metaDescription: $('meta[name="description"]').attr('content')?.trim() ?? null,
    h1,
    h2,
    headings: headingEls,
    canonical: $('link[rel="canonical"]').attr('href')?.trim() ?? null,
    robotsMeta,
    lang: $('html').attr('lang')?.trim() ?? null,
    viewport: $('meta[name="viewport"]').attr('content')?.trim() ?? null,
    anchors,
    images,
    jsonLd,
    mainText,
    wordCount: countWords(mainText),
    paragraphCount: main.find('p').length,
    formCount: main.find('form').length,
    inputCount: main.find('input').length,
    detailsCount: main.find('details').length,
    timeCount: main.find('time').length,
    isNoindex: Boolean(robotsMeta && /noindex/i.test(robotsMeta)),
    is404: urlPath === '/404.html',
    og,
  };
}

function resolveInternalResource(
  href: string,
  fromUrlPath: string,
  baseUrl: string,
): { kind: 'external' | 'skip' | 'internal'; path?: string } {
  if (!href || href.startsWith('#') || /^(mailto|tel|javascript|data):/i.test(href)) return { kind: 'skip' };
  let url: URL;
  try {
    url = new URL(href, new URL(fromUrlPath, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`).href);
  } catch {
    return { kind: 'skip' };
  }
  const base = new URL(baseUrl);
  if (url.origin !== base.origin) return { kind: 'external' };
  let p = url.pathname;
  if (p.endsWith('/index.html')) p = p.slice(0, -'index.html'.length);
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return { kind: 'internal', path: p };
}

/** Read the built static site and extract everything the audits need. */
export async function collectSiteSnapshot(siteDir: string, baseUrl: string): Promise<SiteSnapshot> {
  const distDir = path.join(siteDir, 'dist');
  const allFiles = await walk(distDir);
  const distFiles = allFiles.filter((f) => !f.startsWith('_astro/') || true);
  const pages: SnapshotPage[] = [];
  let notFoundPage: SnapshotPage | null = null;

  for (const rel of allFiles.filter((f) => f.endsWith('.html'))) {
    const html = await readFile(path.join(distDir, rel), 'utf8');
    const page = parsePageHtml(fileToUrlPath(rel), rel, html);
    if (page.is404) notFoundPage = page;
    else pages.push(page);
  }

  let sitemapXml: string | null = null;
  try {
    sitemapXml = await readFile(path.join(distDir, 'sitemap.xml'), 'utf8');
  } catch {
    // missing sitemap is reported by the SEO audit
  }
  const sitemapUrls = sitemapXml
    ? Array.from(sitemapXml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)).map((m) =>
        m[1].replace(/&amp;/g, '&').trim(),
      )
    : [];

  let robotsTxt: string | null = null;
  try {
    robotsTxt = await readFile(path.join(distDir, 'robots.txt'), 'utf8');
  } catch {
    // reported by audit
  }
  let llmsTxt: string | null = null;
  try {
    llmsTxt = await readFile(path.join(distDir, 'llms.txt'), 'utf8');
  } catch {
    // warning only
  }

  const assetSet = new Set(allFiles);
  const externalResources: string[] = [];
  const missingLocalResources = new Set<string>();

  for (const page of [...pages, ...(notFoundPage ? [notFoundPage] : [])]) {
    const candidates: string[] = [
      ...page.anchors.map((a) => a.href),
      ...page.images.map((i) => i.src),
    ];
    const $ = cheerio.load(page.html);
    $('script[src]').each((_, el) => { candidates.push($(el).attr('src') ?? ''); });
    $('link[href]').each((_, el) => { candidates.push($(el).attr('href') ?? ''); });
    for (const href of candidates) {
      if (!href) continue;
      if (/^https?:\/\//i.test(href)) {
        try {
          if (new URL(href).origin !== new URL(baseUrl).origin) externalResources.push(href);
        } catch {
          // ignore malformed
        }
        continue;
      }
      if (href.startsWith('#') || /^(mailto|tel|javascript|data):/i.test(href)) continue;
      const resolved = resolveInternalResource(href, page.urlPath, baseUrl);
      if (resolved.kind !== 'internal' || !resolved.path) continue;
      const p = resolved.path;
      const known =
        p === '/' ||
        pages.some((x) => x.urlPath === p) ||
        assetSet.has(p.slice(1)) ||
        assetSet.has(p === '/' ? 'index.html' : `${p.slice(1)}/index.html`);
      if (!known) missingLocalResources.add(href);
    }
  }

  return {
    siteDir,
    distDir,
    baseUrl: baseUrl.replace(/\/+$/, ''),
    pages: pages.sort((a, b) => a.urlPath.localeCompare(b.urlPath)),
    notFoundPage,
    sitemapUrls,
    sitemapXml,
    robotsTxt,
    llmsTxt,
    distFiles,
    externalResources: Array.from(new Set(externalResources)),
    missingLocalResources: Array.from(missingLocalResources),
    pagesWithForms: pages.filter((p) => p.formCount > 0).length,
  };
}

/**
 * HTTP-level probe: status codes of core pages, sitemap, robots and a random
 * path that must be a real 404 with a noindex meta tag.
 */
export async function probeSiteHttp(origin: string, paths: string[]): Promise<HttpProbeResult> {
  const base = origin.replace(/\/+$/, '');
  const statuses: Record<string, number> = {};
  for (const p of paths) {
    try {
      const res = await fetch(`${base}${p}`, { redirect: 'manual' });
      statuses[p] = res.status;
      await res.text();
    } catch {
      statuses[p] = 0;
    }
  }
  let notFoundStatus = 0;
  let notFoundNoindex = false;
  try {
    const res = await fetch(`${base}/this-path-must-not-exist-${Date.now()}/`, { redirect: 'manual' });
    notFoundStatus = res.status;
    const html = await res.text();
    notFoundNoindex = /noindex/i.test(html);
  } catch {
    // leave zeros
  }
  return { statuses, notFoundStatus, notFoundNoindex, probedAt: new Date().toISOString() };
}
