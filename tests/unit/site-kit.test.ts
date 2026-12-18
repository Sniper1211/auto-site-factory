import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SiteSpecSchema, resolveProjectConfig } from '@asf/contracts';
import {
  PERCENTAGE_EVIDENCE_IDS,
  buildPercentageCalculatorSpec,
  generatePercentageCalculatorSite,
  pageContentByLocale,
} from '@asf/site-kits';

const spec = buildPercentageCalculatorSpec({
  projectSlug: 'percentage-calculator',
  primaryKeyword: 'percentage calculator',
  operatorName: 'Auto Site Factory Demo',
  contactUrl: 'https://github.com/Sniper1211/auto-site-factory/issues',
});

describe('percentage-calculator blueprint', () => {
  it('is a valid SiteSpec', () => {
    expect(SiteSpecSchema.safeParse(spec).success).toBe(true);
    expect(spec.siteType).toBe('calculator');
    expect(spec.framework).toBe('astro');
  });

  it('contains the required page set', () => {
    const slugs = spec.pages.map((p) => p.slug);
    for (const required of ['/', '/percentage-calculator', '/about', '/contact', '/privacy', '/terms']) {
      expect(slugs).toContain(required);
    }
    expect(slugs.length).toBeGreaterThanOrEqual(8);
  });

  it('title 10–60 chars, meta description 120–160 chars, all unique', () => {
    const titles = spec.pages.map((p) => p.title);
    const descriptions = spec.pages.map((p) => p.metaDescription);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descriptions).size).toBe(descriptions.length);
    for (const p of spec.pages) {
      expect(p.title.length).toBeGreaterThanOrEqual(10);
      expect(p.title.length).toBeLessThanOrEqual(60);
      const isCjk = (p.metaDescription.match(/[\u4e00-\u9fff]/g)?.length ?? 0) >= 10;
      expect(p.metaDescription.length).toBeGreaterThanOrEqual(isCjk ? 60 : 120);
      expect(p.metaDescription.length).toBeLessThanOrEqual(isCjk ? 110 : 160);
      expect(p.h1).not.toBe(p.title);
    }
  });

  it('every page has content and every evidence reference resolves', () => {
    const ids = new Set(spec.evidences.map((e) => e.id));
    for (const p of spec.pages) {
      const dictionary = p.locale.startsWith('zh') ? pageContentByLocale['zh-CN'] : pageContentByLocale.en;
      expect(dictionary[p.slug], `${p.locale} ${p.slug}`).toBeTruthy();
      for (const ref of p.evidence) expect(ids.has(ref.evidenceId)).toBe(true);
    }
    for (const c of spec.claims) {
      for (const id of c.evidenceIds) expect(ids.has(id)).toBe(true);
    }
    expect(spec.evidences.map((e) => e.id)).toContain(PERCENTAGE_EVIDENCE_IDS.mathIsFun);
  });

  it('ships a Chinese counterpart for every English page (English stays primary)', () => {
    expect(spec.primaryLocale).toBe('en');
    expect(spec.supportedLocales).toEqual(expect.arrayContaining(['en', 'zh-CN']));
    const enPages = spec.pages.filter((p) => p.locale === 'en');
    const zhPages = spec.pages.filter((p) => p.locale === 'zh-CN');
    expect(enPages.length).toBe(9);
    expect(zhPages.length).toBe(9);
    for (const en of enPages) {
      expect(zhPages.some((zh) => zh.pageType === en.pageType && zh.slug.startsWith('/zh'))).toBe(true);
      expect(en.slug.startsWith('/zh')).toBe(false);
    }
    expect(spec.pages.filter((p) => p.slug.startsWith('/zh')).length).toBe(9);
  });

  it('ships 3 calculator modes and edge-case test cases', () => {
    const feature = spec.features[0];
    expect(feature.blueprint).toBe('percentage-calculator');
    expect(feature.testCases.length).toBeGreaterThanOrEqual(4);
    expect(feature.testCases.some((t) => t.expected === null)).toBe(true);
  });

  it('does not use ads or affiliate monetization', () => {
    expect(spec.monetization).toEqual(['none']);
    expect(spec.dataInventory.some((d) => d.collected)).toBe(true); // hosting logs only
    expect(spec.dataInventory.find((d) => d.category === 'cookies')?.collected).toBe(false);
  });
});

describe('generator safety and output', () => {
  it('writes a complete Astro site into <root>/sites/<slug>', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'asf-kit-'));
    try {
      const result = await generatePercentageCalculatorSite({
        spec,
        config: resolveProjectConfig({}),
        repoRoot: root,
        baseUrl: 'http://127.0.0.1:4321',
      });
      expect(result.siteDir).toBe(path.join(root, 'sites', 'percentage-calculator'));
      for (const file of [
        'package.json',
        'astro.config.mjs',
        'src/pages/index.astro',
        'src/pages/percentage-calculator/index.astro',
        'src/lib/percentage.ts',
        'src/pages/404.astro',
        'src/pages/zh/index.astro',
        'src/pages/zh/percentage-calculator/index.astro',
        'src/lib/i18n.ts',
        '页面清单.csv',
        '.asf-generated.json',
      ]) {
        expect(result.files).toContain(file);
      }
      const pkg = JSON.parse(await readFile(path.join(result.siteDir, 'package.json'), 'utf8'));
      expect(pkg.name).toBe('@asf/site-percentage-calculator');
      expect(pkg.scripts.build).toBe('astro build');
      const csv = await readFile(path.join(result.siteDir, '页面清单.csv'), 'utf8');
      expect(csv.split('\n')[0]).toBe('url,type,title,description,lastmod,status');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('refuses to overwrite a non-generated directory', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'asf-kit-'));
    try {
      await generatePercentageCalculatorSite({ spec, config: resolveProjectConfig({}), repoRoot: root });
      await rm(path.join(root, 'sites', 'percentage-calculator', '.asf-generated.json'));
      await expect(
        generatePercentageCalculatorSite({ spec, config: resolveProjectConfig({}), repoRoot: root }),
      ).rejects.toThrow(/Refusing to overwrite/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects path traversal slugs', async () => {
    const badSpec = { ...spec, projectSlug: '../evil' };
    await expect(
      generatePercentageCalculatorSite({ spec: badSpec as any, config: resolveProjectConfig({}), repoRoot: '/tmp' }),
    ).rejects.toThrow();
  });
});
