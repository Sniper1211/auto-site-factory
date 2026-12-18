import type { AuditCheck, AuditResult, ProjectConfig, SiteSpec } from '@asf/contracts';
import { jaccard, normalizePageSlug, shingles } from '@asf/shared';
import type { HttpProbeResult, SiteSnapshot, SnapshotPage } from './snapshot';
import { buildAuditResult, listEvidence, makeCheck } from './scoring';

export interface SeoAuditContext {
  snapshot: SiteSnapshot;
  spec: SiteSpec;
  config: ProjectConfig;
  http?: HttpProbeResult | null;
  /** Locale of the source keyword, e.g. en-US. Used for the language-alignment gate. */
  keywordLocale?: string | null;
}

interface RobotsGroup {
  agents: string[];
  rules: Array<{ type: string; value: string }>;
}

export function parseRobotsTxt(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) {
      current = null;
      lastWasAgent = false;
      continue;
    }
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (current) {
      current.rules.push({ type: key, value });
      lastWasAgent = false;
    }
  }
  return groups;
}

function disallowAll(group: RobotsGroup): boolean {
  const deniesRoot = group.rules.some((r) => r.type === 'disallow' && r.value === '/');
  const allowsRoot = group.rules.some((r) => r.type === 'allow' && r.value === '/');
  return deniesRoot && !allowsRoot;
}

function collectLdTypes(parsed: unknown): string[] {
  const types: string[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) {
      for (const n of node) visit(n);
      return;
    }
    if (!node || typeof node !== 'object') return;
    const obj = node as Record<string, unknown>;
    const t = obj['@type'];
    if (typeof t === 'string') types.push(t);
    else if (Array.isArray(t)) for (const x of t) if (typeof x === 'string') types.push(x);
    if (obj['@graph']) visit(obj['@graph']);
    if (obj.mainEntity) visit(obj.mainEntity);
  };
  visit(parsed);
  return types;
}

function pageLinks(page: SnapshotPage, baseUrl: string, known: Set<string>): string[] {
  const out = new Set<string>();
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return [];
  }
  for (const anchor of page.anchors) {
    const href = anchor.href;
    if (!href || href.startsWith('#') || /^(mailto|tel|javascript|data):/i.test(href)) continue;
    try {
      const url = new URL(href, new URL(page.urlPath, `${base.origin}/`).href);
      if (url.origin !== base.origin) continue;
      let p = url.pathname;
      if (p.endsWith('/index.html')) p = p.slice(0, -'index.html'.length);
      if (p.length > 1) p = p.replace(/\/+$/, '');
      if (known.has(p)) out.add(p);
    } catch {
      // ignore malformed hrefs; they surface in the broken-link check
    }
  }
  return [...out];
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function runSeoAudit(ctx: SeoAuditContext): AuditResult {
  const { snapshot, spec, config: _config, http, keywordLocale } = ctx;
  const checks: AuditCheck[] = [];
  const add = (
    id: string,
    title: string,
    severity: AuditCheck['severity'],
    status: AuditCheck['status'],
    evidence: string[],
    remediation?: string,
  ) => checks.push(makeCheck(id, title, severity, status, evidence, remediation));

  const specPages = spec.pages.map((p) => ({ ...p, slug: normalizePageSlug(p.slug) }));
  const pageMap = new Map(snapshot.pages.map((p) => [p.urlPath, p]));
  const specBySlug = new Map(specPages.map((p) => [p.slug, p]));
  const allPagePaths = new Set(snapshot.pages.map((p) => p.urlPath));
  const missingPages = specPages.filter((p) => !pageMap.has(p.slug)).map((p) => p.slug);
  add(
    'SEO-000',
    'SiteSpec 中的页面全部构建',
    'critical',
    missingPages.length ? 'fail' : 'pass',
    missingPages.length
      ? listEvidence(missingPages.map((s) => `缺少 ${s}`))
      : [`dist 中找到 ${snapshot.pages.length} 个页面，覆盖 SiteSpec 的 ${specPages.length} 个页面`],
    '重新运行构建并确认所有页面路由存在',
  );

  const indexableSpec = specPages.filter((p) => p.indexingPolicy === 'index');
  const indexable = indexableSpec.map((p) => pageMap.get(p.slug)).filter(Boolean) as SnapshotPage[];
  const allSnapshot = snapshot.pages;

  // ---- SEO-001 HTTP status ------------------------------------------------
  if (http) {
    const bad = indexableSpec
      .map((p) => ({ slug: p.slug, status: http.statuses[p.slug] ?? 0 }))
      .filter((x) => x.status !== 200);
    add(
      'SEO-001',
      '核心页面返回 200',
      'critical',
      bad.length ? 'fail' : 'pass',
      bad.length
        ? listEvidence(bad.map((b) => `${b.slug} → HTTP ${b.status}`))
        : [`${indexableSpec.length} 个可索引页面全部返回 200 (probe ${http.probedAt})`],
      '修复路由或构建输出，确保可索引页面返回 200',
    );
  } else {
    add('SEO-001', '核心页面返回 200', 'critical', 'not_applicable', ['未提供 HTTP probe 结果，仅检查了静态构建产物'], '运行 probeSiteHttp() 并通过 HTTP 复验');
  }

  // ---- SEO-002 title ------------------------------------------------------
  const missingTitles = indexable.filter((p) => !p.title).map((p) => p.urlPath);
  const titleBuckets = new Map<string, string[]>();
  for (const p of indexable) {
    if (p.title) {
      const key = `${(p.lang ?? 'en').toLowerCase().split('-')[0]}|${p.title}`;
      titleBuckets.set(key, [...(titleBuckets.get(key) ?? []), p.urlPath]);
    }
  }
  const dupTitles = [...titleBuckets.entries()].filter(([, list]) => list.length > 1);
  add(
    'SEO-002',
    'Title 存在且全站唯一',
    'high',
    missingTitles.length || dupTitles.length ? 'fail' : 'pass',
    missingTitles.length || dupTitles.length
      ? [...missingTitles.map((s) => `缺 title: ${s}`), ...dupTitles.map(([k, l]) => `重复: “${k.split('|').slice(1).join('|')}” ×${l.length} (${l.join(', ')})`)]
      : [`${indexable.length} 个可索引页 title 均存在且唯一`],
    '为每个页面写独立 title',
  );
  const badTitleLength = indexable.filter((p) => p.title && (p.title.length > 60 || p.title.length < 10));
  add(
    'SEO-002L',
    'Title 长度 10–60 字符',
    'high',
    badTitleLength.length ? 'fail' : 'pass',
    badTitleLength.length
      ? badTitleLength.map((p) => `${p.urlPath} title ${p.title!.length} 字符`)
      : [`最长 ${Math.max(0, ...indexable.map((p) => p.title?.length ?? 0))} 字符`],
    '把 title 控制在 10–60 字符',
  );

  // ---- SEO-003 meta description ------------------------------------------
  const missingDesc = indexable.filter((p) => !p.metaDescription).map((p) => p.urlPath);
  const descBuckets = new Map<string, string[]>();
  for (const p of indexable) {
    if (p.metaDescription) {
      const key = `${(p.lang ?? 'en').toLowerCase().split('-')[0]}|${p.metaDescription}`;
      descBuckets.set(key, [...(descBuckets.get(key) ?? []), p.urlPath]);
    }
  }
  const dupDesc = [...descBuckets.entries()].filter(([, list]) => list.length > 1);
  add(
    'SEO-003',
    'Meta description 存在且全站唯一',
    'high',
    missingDesc.length || dupDesc.length ? 'fail' : 'pass',
    missingDesc.length || dupDesc.length
      ? [...missingDesc.map((s) => `缺 description: ${s}`), ...dupDesc.map(([, l]) => `重复 description ×${l.length}: ${l.join(', ')}`)]
      : [`${indexable.length} 个可索引页 description 均存在且唯一`],
    '为每个页面写独立的 meta description',
  );
  const isCjkText = (value: string) => (value.match(/[\u4e00-\u9fff]/g)?.length ?? 0) >= 10;
  const descBounds = (value: string): [number, number] => (isCjkText(value) ? [60, 110] : [120, 160]);
  const badDescLength = indexable.filter((p) => {
    if (!p.metaDescription) return false;
    const [min, max] = descBounds(p.metaDescription);
    return p.metaDescription.length < min || p.metaDescription.length > max;
  });
  add(
    'SEO-003L',
    'Meta description 长度：英文 120–160 / 中文 60–110 字符',
    'high',
    badDescLength.length ? 'fail' : 'pass',
    badDescLength.length
      ? badDescLength.map((p) => `${p.urlPath} description ${p.metaDescription!.length} 字符`)
      : [`${indexable.length} 个页面 description 长度均在对应语言区间内`],
    '把 description 控制在对应语言区间（英文 120–160，中文 60–110）',
  );

  // ---- SEO-004 H1 ----------------------------------------------------------
  const h1Problems = indexable.filter((p) => p.h1.length !== 1).map((p) => `${p.urlPath} 有 ${p.h1.length} 个 H1`);
  add(
    'SEO-004',
    '每个可索引页恰好一个 H1',
    'high',
    h1Problems.length ? 'fail' : 'pass',
    h1Problems.length ? listEvidence(h1Problems) : [`${indexable.length} 个页面 H1 均为 1 个`],
    '每页保留一个主标题',
  );
  const h1EqualsTitle = indexable.filter(
    (p) => p.h1.length === 1 && p.title && normalizeText(p.h1[0]) === normalizeText(p.title),
  );
  add(
    'SEO-004B',
    'H1 与 title 不重复',
    'medium',
    h1EqualsTitle.length ? 'fail' : 'pass',
    h1EqualsTitle.length ? h1EqualsTitle.map((p) => `${p.urlPath} H1 与 title 相同`) : ['所有页面 H1 与 title 不同'],
    '让 H1 表达页面主问题，而不是复制 title',
  );

  // ---- SEO-005 canonical ----------------------------------------------------
  const canonicalIssues: string[] = [];
  const canonicalBuckets = new Map<string, string[]>();
  for (const p of indexable) {
    const expected = `${snapshot.baseUrl}${p.urlPath}`;
    if (!p.canonical) canonicalIssues.push(`${p.urlPath} 缺 canonical`);
    else {
      if (!/^https?:\/\//i.test(p.canonical)) canonicalIssues.push(`${p.urlPath} canonical 非绝对 URL: ${p.canonical}`);
      if (p.canonical.replace(/\/$/, '') !== expected.replace(/\/$/, '')) canonicalIssues.push(`${p.urlPath} canonical=${p.canonical} ≠ ${expected}`);
      canonicalBuckets.set(p.canonical, [...(canonicalBuckets.get(p.canonical) ?? []), p.urlPath]);
    }
  }
  for (const [c, list] of canonicalBuckets) if (list.length > 1) canonicalIssues.push(`canonical 重复 ${c}: ${list.join(', ')}`);
  add(
    'SEO-005',
    'Canonical 自指、绝对且与规范域名一致',
    'high',
    canonicalIssues.length ? 'fail' : 'pass',
    canonicalIssues.length ? listEvidence(canonicalIssues) : [`${indexable.length} 个页面 canonical 均为 ${snapshot.baseUrl} 下的自指绝对 URL`],
    '生成指向 baseUrl + 页面路径的 canonical',
  );

  // ---- SEO-006 robots meta vs policy --------------------------------------
  const noindexMistakes = indexable.filter((p) => p.isNoindex).map((p) => p.urlPath);
  const shouldNoindex = specPages.filter((p) => p.indexingPolicy === 'noindex');
  const missingNoindex = shouldNoindex.filter((p) => {
    const snap = pageMap.get(p.slug);
    return snap ? !snap.isNoindex : false;
  });
  add(
    'SEO-006',
    '可索引页未被 noindex，noindex 页按策略生效',
    'high',
    noindexMistakes.length || missingNoindex.length ? 'fail' : 'pass',
    noindexMistakes.length || missingNoindex.length
      ? [...noindexMistakes.map((s) => `可索引页被 noindex: ${s}`), ...missingNoindex.map((s) => `策略 noindex 未生效: ${s.slug}`)]
      : [`可索引页 ${indexable.length} 个均未 noindex；策略 noindex ${shouldNoindex.length} 个`],
    '检查 robots meta 的模板继承',
  );

  // ---- SEO-007 sitemap ------------------------------------------------------
  const expectedSet = new Set(indexableSpec.map((p) => `${snapshot.baseUrl}${p.slug}`));
  const actualLocs = snapshot.sitemapUrls;
  const sitemapMissing = [...expectedSet].filter((u) => !actualLocs.includes(u));
  const sitemapExtra = actualLocs.filter((u) => !expectedSet.has(u));
  const sitemapDuplicates = actualLocs.filter((u, i) => actualLocs.indexOf(u) !== i);
  const sitemapIssues: string[] = [];
  if (!snapshot.sitemapXml) sitemapIssues.push('sitemap.xml 不存在');
  if (snapshot.sitemapXml && !/<urlset[\s>]/.test(snapshot.sitemapXml)) sitemapIssues.push('sitemap 不是 urlset XML');
  if (sitemapMissing.length) sitemapIssues.push(`缺少可索引 URL ${sitemapMissing.length} 个: ${sitemapMissing.slice(0, 3).join(', ')}`);
  if (sitemapExtra.length) sitemapIssues.push(`包含非规范/不可索引 URL ${sitemapExtra.length} 个: ${sitemapExtra.slice(0, 3).join(', ')}`);
  if (sitemapDuplicates.length) sitemapIssues.push(`重复 loc: ${sitemapDuplicates.slice(0, 3).join(', ')}`);
  add(
    'SEO-007',
    'Sitemap 仅包含规范的、可索引的页面且 URL 集合一致',
    'high',
    sitemapIssues.length ? 'fail' : 'pass',
    sitemapIssues.length ? sitemapIssues : [`sitemap 有 ${actualLocs.length} 个 loc，与 ${expectedSet.size} 个可索引页面一致`],
    '由页面清单生成 sitemap，排除 noindex/404/重定向页',
  );

  // ---- SEO-008 reachability & inlinks --------------------------------------
  const graph = new Map<string, string[]>();
  const inlinks = new Map<string, number>();
  for (const p of allSnapshot) inlinks.set(p.urlPath, 0);
  for (const p of allSnapshot) {
    const targets = pageLinks(p, snapshot.baseUrl, allPagePaths);
    graph.set(p.urlPath, targets);
    for (const t of targets) if (t !== p.urlPath) inlinks.set(t, (inlinks.get(t) ?? 0) + 1);
  }
  const reachable = new Set<string>();
  const queue = ['/'];
  while (queue.length) {
    const cur = queue.shift()!;
    if (reachable.has(cur)) continue;
    reachable.add(cur);
    for (const next of graph.get(cur) ?? []) if (!reachable.has(next)) queue.push(next);
  }
  const unreachable = indexableSpec.map((p) => p.slug).filter((s) => !reachable.has(s));
  add(
    'SEO-008',
    '所有可索引页面都能通过可抓取 <a href> 从首页到达',
    'high',
    unreachable.length ? 'fail' : 'pass',
    unreachable.length ? listEvidence(unreachable.map((s) => `不可达: ${s}`)) : [`从 / 出发 BFS 覆盖 ${indexableSpec.length} 个可索引页面`],
    '在页脚分组导航或正文中加入真实 <a href> 链接',
  );
  const orphans = indexable.filter((p) => p.urlPath !== '/' && (inlinks.get(p.urlPath) ?? 0) === 0).map((p) => p.urlPath);
  add(
    'SEO-020',
    '无孤立页面（站内入链 > 0）',
    'low',
    orphans.length ? 'warning' : 'pass',
    orphans.length ? orphans.map((s) => `0 入链: ${s}`) : [`最小入链数 ${Math.min(...indexable.filter((p) => p.urlPath !== '/').map((p) => inlinks.get(p.urlPath) ?? 0), 0)}（不含首页）`],
    '为孤立页面增加站内链接',
  );

  // ---- SEO-009 broken internal links/resources ----------------------------
  add(
    'SEO-009',
    '站内链接与本地资源无死链',
    'high',
    snapshot.missingLocalResources.length ? 'fail' : 'pass',
    snapshot.missingLocalResources.length
      ? listEvidence(snapshot.missingLocalResources.map((s) => `missing: ${s}`))
      : ['所有站内 href/src 均在 dist 中找到对应文件'],
    '修复 href 拼写或补齐静态资源',
  );

  // ---- SEO-010 structured data ---------------------------------------------
  const ldParseErrors: string[] = [];
  const ldMissing: string[] = [];
  const ldTypeMissing: string[] = [];
  for (const sp of specPages) {
    const p = pageMap.get(sp.slug);
    if (!p) continue;
    for (const block of p.jsonLd) if (block.parseError) ldParseErrors.push(`${p.urlPath}: ${block.parseError}`);
    if (p.jsonLd.length === 0) ldMissing.push(`${p.urlPath} 无 JSON-LD`);
    const present = p.jsonLd.flatMap((b) => (b.parsed ? collectLdTypes(b.parsed) : []));
    for (const expectedType of sp.schemaTypes ?? []) {
      if (!present.includes(expectedType)) ldTypeMissing.push(`${p.urlPath} 缺 ${expectedType}`);
    }
  }
  add(
    'SEO-010A',
    'JSON-LD 语法合法',
    'critical',
    ldParseErrors.length ? 'fail' : 'pass',
    ldParseErrors.length ? listEvidence(ldParseErrors) : [`${indexable.reduce((n, p) => n + p.jsonLd.length, 0)} 个 JSON-LD 块均可解析`],
    '修复 JSON-LD 的语法',
  );
  add(
    'SEO-010B',
    '声明的结构化数据类型均存在',
    'medium',
    ldMissing.length || ldTypeMissing.length ? 'fail' : 'pass',
    ldMissing.length || ldTypeMissing.length ? listEvidence([...ldMissing, ...ldTypeMissing]) : ['所有页面的 schemaTypes 都在 JSON-LD 中出现'],
    '只对有真实可见内容的页面添加对应 schema',
  );

  // ---- SEO-011 image alt ----------------------------------------------------
  const missingAlt: string[] = [];
  for (const p of indexable) {
    for (const img of p.images) if (img.alt === null) missingAlt.push(`${p.urlPath} → ${img.src}`);
  }
  add(
    'SEO-011',
    '内容图片均有 alt 属性',
    'medium',
    missingAlt.length ? 'fail' : 'pass',
    missingAlt.length ? listEvidence(missingAlt) : ['站内无可缺失 alt 的内容图片（或均已提供 alt）'],
    '为有信息量的图片写 alt，装饰图用 alt=""',
  );

  // ---- SEO-012 mobile viewport ---------------------------------------------
  const missingViewport = indexable.filter((p) => !p.viewport).map((p) => p.urlPath);
  add(
    'SEO-012',
    '移动端 viewport meta 存在',
    'high',
    missingViewport.length ? 'fail' : 'pass',
    missingViewport.length ? listEvidence(missingViewport) : [`${indexable.length} 个页面均声明 viewport`],
    '在 <head> 中加入 width=device-width, initial-scale=1',
  );

  // ---- SEO-013 duplicate content -------------------------------------------
  const shingleMap = indexable.map((p) => ({ path: p.urlPath, set: shingles(p.mainText, 8) }));
  let maxSim = 0;
  let maxPair: [string, string] | null = null;
  const simPairs: string[] = [];
  for (let i = 0; i < shingleMap.length; i += 1) {
    for (let j = i + 1; j < shingleMap.length; j += 1) {
      const sim = jaccard(shingleMap[i].set, shingleMap[j].set);
      if (sim > maxSim) {
        maxSim = sim;
        maxPair = [shingleMap[i].path, shingleMap[j].path];
      }
      if (sim > 0.3) simPairs.push(`${shingleMap[i].path} ↔ ${shingleMap[j].path}: ${sim.toFixed(2)}`);
    }
  }
  add(
    'SEO-013',
    '页面正文 8-gram 相似度全部 ≤ 0.30',
    'high',
    simPairs.length ? 'fail' : 'pass',
    simPairs.length
      ? listEvidence(simPairs)
      : [`最高相似度 ${maxSim.toFixed(3)}${maxPair ? `（${maxPair[0]} ↔ ${maxPair[1]}）` : '（仅有 1 页）'}`],
    '为每页写独立的任务型内容，禁止模板换词批量页',
  );

  // ---- SEO-014 word count on demand pages ----------------------------------
  const demandPages = indexable.filter((p) => {
    const t = specBySlug.get(p.urlPath)?.pageType;
    return t === 'home' || t === 'tool' || t === 'guide';
  });
  const shortPages = demandPages.filter((p) => p.wordCount < 500);
  add(
    'SEO-014',
    '需求页正文 ≥ 500 词',
    'high',
    shortPages.length ? 'fail' : 'pass',
    shortPages.length
      ? listEvidence(shortPages.map((p) => `${p.urlPath} ${p.wordCount} 词`))
      : [`${demandPages.length} 个需求页词数：${demandPages.map((p) => `${p.urlPath} ${p.wordCount}`).join('; ')}`],
    '补充有独立价值的内容段落（不要凑词）',
  );

  // ---- SEO-015 404 ---------------------------------------------------------
  if (http) {
    const ok404 = http.notFoundStatus === 404 && http.notFoundNoindex && Boolean(snapshot.notFoundPage?.isNoindex);
    add(
      'SEO-015',
      '随机不存在路径返回真 404 + noindex',
      'high',
      ok404 ? 'pass' : 'fail',
      [
        `随机路径 HTTP ${http.notFoundStatus}`,
        `404 页 noindex=${http.notFoundNoindex ? '是' : '否'}`,
        `静态 404.html 存在=${snapshot.notFoundPage ? '是' : '否'}`,
      ],
      '使用静态 404 页面（Astro 404.astro），不要重定向到首页',
    );
  } else {
    add('SEO-015', '随机不存在路径返回真 404 + noindex', 'high', 'not_applicable', ['未提供 HTTP probe，无法验证状态码'], '通过 HTTP probe 复验 404');
  }

  // ---- SEO-016 robots.txt --------------------------------------------------
  const robotsIssues: string[] = [];
  const robotsWarnings: string[] = [];
  if (!snapshot.robotsTxt) robotsIssues.push('robots.txt 不存在');
  else {
    const groups = parseRobotsTxt(snapshot.robotsTxt);
    const star = groups.find((g) => g.agents.includes('*'));
    if (star && disallowAll(star)) robotsIssues.push('User-agent: * 被 Disallow: /');
    if (!star) robotsWarnings.push('没有 User-agent: * 组');
    const sitemapLine = snapshot.robotsTxt
      .split(/\r?\n/)
      .map((l) => l.replace(/#.*$/, '').trim())
      .find((l) => /^sitemap\s*:/i.test(l));
    if (!sitemapLine) robotsIssues.push('缺少 Sitemap 指令');
    else if (!sitemapLine.includes(`${snapshot.baseUrl}/sitemap.xml`)) robotsIssues.push(`Sitemap 指令不是规范地址: ${sitemapLine}`);

    const policy = ctx.config.robots_policy;
    const expectations: Array<[string, boolean]> = [
      ['Googlebot', policy.allow_googlebot],
      ['Bingbot', policy.allow_bingbot],
      ['OAI-SearchBot', policy.allow_oai_searchbot],
      ['GPTBot', policy.allow_gptbot],
    ];
    for (const [agent, allowed] of expectations) {
      const group = groups.find((g) => g.agents.includes(agent.toLowerCase()));
      if (!group) {
        if (agent === 'OAI-SearchBot' || agent === 'GPTBot') robotsWarnings.push(`缺少显式的 ${agent} 组`);
        if (allowed && star && disallowAll(star)) robotsIssues.push(`${agent} 继承全站禁止`);
        continue;
      }
      if (allowed && disallowAll(group)) robotsIssues.push(`${agent} 被禁止但策略为允许`);
      if (!allowed && !disallowAll(group)) robotsWarnings.push(`${agent} 未被明确禁止但策略为禁止`);
    }
  }
  add(
    'SEO-016',
    'robots.txt 由项目策略生成且未误封生产站',
    'high',
    robotsIssues.length ? 'fail' : robotsWarnings.length ? 'warning' : 'pass',
    robotsIssues.length ? [...robotsIssues, ...robotsWarnings] : robotsWarnings.length ? robotsWarnings : ['Allow: /，Sitemap 正确，Googlebot/Bingbot/OAI-SearchBot 允许，GPTBot 单独禁止'],
    '按 robots_policy 生成 robots.txt 并保留 Sitemap 指令',
  );

  // ---- SEO-017 llms.txt -----------------------------------------------------
  add(
    'SEO-017',
    'llms.txt 存在且非空',
    'low',
    snapshot.llmsTxt && snapshot.llmsTxt.trim().length > 20 ? 'pass' : 'warning',
    [snapshot.llmsTxt ? `llms.txt ${snapshot.llmsTxt.length} 字符` : 'llms.txt 缺失'],
    '增加 /llms.txt，列出站点主要页面与说明',
  );

  // ---- SEO-018 OG / Twitter basics -----------------------------------------
  const missingOg = indexable.filter((p) => !p.og['og:title'] || !p.og['og:description']).map((p) => p.urlPath);
  add(
    'SEO-018',
    '每页具备 og:title / og:description',
    'low',
    missingOg.length ? 'warning' : 'pass',
    missingOg.length ? listEvidence(missingOg) : ['所有页面均含 og:title 与 og:description'],
    '补齐 Open Graph 基础字段（每页独立 og:image 为 P1）',
  );

  // ---- SEO-019 lang ---------------------------------------------------------
  const langIssues = indexable.filter((p) => {
    if (!p.lang) return true;
    return !/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/.test(p.lang);
  });
  const langMismatch = indexable.filter((p) => {
    const expected = specBySlug.get(p.urlPath)?.locale ?? spec.primaryLocale;
    return p.lang && p.lang.toLowerCase().split('-')[0] !== expected.toLowerCase().split('-')[0];
  });
  add(
    'SEO-019',
    '<html lang> 合法且与页面语言一致',
    'medium',
    langIssues.length || langMismatch.length ? 'fail' : 'pass',
    langIssues.length || langMismatch.length
      ? [...langIssues.map((p) => `${p.urlPath} lang 缺失或非法`), ...langMismatch.map((p) => `${p.urlPath} lang=${p.lang}`)]
      : [`${indexable.length} 个页面 lang 均与各自 SiteSpec.locale 一致`],
    '把 lang 设置为 BCP47 语言标签并逐语言匹配',
  );

  // ---- SEO-025 hreflang alternates (bilingual sites) ------------------------
  const localeCount = new Set(specPages.map((p) => p.locale.toLowerCase().split('-')[0])).size;
  if (localeCount > 1) {
    const missingAlternates = indexable
      .filter(
        (p) =>
          !p.html.includes('hreflang="en"') ||
          !p.html.includes('hreflang="zh-CN"') ||
          !p.html.includes('hreflang="x-default"'),
      )
      .map((p) => p.urlPath);
    add(
      'SEO-025',
      '多语言页面具备 hreflang 互链（en / zh-CN / x-default）',
      'high',
      missingAlternates.length ? 'fail' : 'pass',
      missingAlternates.length
        ? listEvidence(missingAlternates.map((s) => `缺 hreflang: ${s}`))
        : [`${indexable.length} 个页面均含 en、zh-CN 互链及 x-default`],
      '为每个语言版本输出指向对应译文的 hreflang，并声明 x-default',
    );
  }

  // ---- SEO-026 keyword locale ↔ page primary locale -----------------------
  if (keywordLocale) {
    const keywordBase = keywordLocale.toLowerCase().split('-')[0];
    const primaryBase = spec.primaryLocale.toLowerCase().split('-')[0];
    add(
      'SEO-026',
      '主关键词语言与页面主语言一致',
      'high',
      keywordBase === primaryBase ? 'pass' : 'fail',
      [`keyword locale=${keywordLocale}；spec.primaryLocale=${spec.primaryLocale}`],
      '页面主语言必须匹配关键词的目标语言；其他语言作为翻译/补充页（当前站点为 en 主 + zh-CN 副）',
    );
  }

  // ---- SEO-021 paragraph presence ------------------------------------------
  const thinPages = indexable.filter((p) => p.paragraphCount < 2).map((p) => `${p.urlPath} ${p.paragraphCount} 段`);
  add(
    'SEO-021',
    '每个可索引页正文有可读的段落结构',
    'medium',
    thinPages.length ? 'fail' : 'pass',
    thinPages.length ? thinPages : ['所有可索引页均至少 2 个 <p> 段落'],
    '确保正文在初始 HTML 中，不要只依赖 JS 渲染',
  );

  const result = buildAuditResult('seo', checks, {
    metrics: {
      pagesChecked: indexable.length,
      wordCounts: Object.fromEntries(indexable.map((p) => [p.urlPath, p.wordCount])),
      maxSimilarity: Number(maxSim.toFixed(3)),
      sitemapLocs: snapshot.sitemapUrls.length,
      externalResources: snapshot.externalResources.length,
    },
    summary: `SEO 结构化审计：${indexable.length} 个可索引页面，最高 8-gram 相似度 ${maxSim.toFixed(3)}，sitemap ${snapshot.sitemapUrls.length} 条。`,
  });
  return result;
}
