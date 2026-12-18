import type { AuditCheck, AuditResult, ProjectConfig, SiteSpec } from '@asf/contracts';
import type { SiteSnapshot } from './snapshot';
import { buildAuditResult, makeCheck, scoreAuditChecks } from './scoring';
import { parseRobotsTxt } from './seo';

export interface GeoAuditContext {
  snapshot: SiteSnapshot;
  spec: SiteSpec;
  config: ProjectConfig;
}

type GeoCategory = 'qa' | 'evidence' | 'distinctive' | 'structure' | 'technical';

export function runGeoAudit(ctx: GeoAuditContext): AuditResult {
  const { snapshot, spec, config } = ctx;
  const checks: AuditCheck[] = [];
  const categories: Record<string, GeoCategory> = {};
  const add = (
    id: string,
    category: GeoCategory,
    title: string,
    severity: AuditCheck['severity'],
    status: AuditCheck['status'],
    evidence: string[],
    remediation?: string,
  ) => {
    categories[id] = category;
    checks.push(makeCheck(id, title, severity, status, evidence, remediation));
  };

  const indexable = snapshot.pages.filter((p) => !p.isNoindex);
  const core = indexable.filter((p) => {
    const specPage = spec.pages.find((s) => s.slug === p.urlPath);
    return specPage ? ['home', 'tool', 'guide'].includes(specPage.pageType) : false;
  });
  const operator = spec.operator;

  // ---- GEO-001: direct answers and depth -----------------------------------
  const thinCore = core.filter((p) => p.wordCount < 500 || p.h2.length < 2).map((p) => `${p.urlPath} words=${p.wordCount} h2=${p.h2.length}`);
  add(
    'GEO-001',
    'qa',
    '核心问题在页首被直接回答，并有足够展开',
    'high',
    thinCore.length ? 'fail' : 'pass',
    thinCore.length ? thinCore : [`${core.length} 个核心页词数 500+ 且至少 2 个 H2 小节`],
    '在页首用一段话直接回答主问题，再用示例小节展开',
  );

  // ---- GEO-002: evidence cited in the page & chain of custody --------------
  const evidences = spec.evidences ?? [];
  const evidenceIds = new Set(evidences.map((e) => e.id));
  const factClaims = (spec.claims ?? []).filter((c) => c.kind === 'fact');
  const claimsWithoutEvidence = factClaims.filter(
    (c) => c.evidenceIds.length === 0 || c.evidenceIds.some((id) => !evidenceIds.has(id)),
  );
  const externalLinks = indexable.flatMap((p) => p.anchors.map((a) => a.href)).filter((h) => /^https?:\/\//i.test(h));
  const evidenceCitedInHtml = evidences.some((e) => e.sourceUrl && externalLinks.includes(e.sourceUrl));
  const evidenceProblems: string[] = [];
  if (evidences.length === 0) evidenceProblems.push('没有 evidence 记录');
  if (claimsWithoutEvidence.length) evidenceProblems.push(`事实主张缺证据: ${claimsWithoutEvidence.map((c) => c.id).join(', ')}`);
  if (!evidenceCitedInHtml) evidenceProblems.push('页面中没有出现来源 URL 的链接');
  const missingLicense = evidences.filter((e) => !e.licenseNote?.trim());
  add(
    'GEO-002',
    'evidence',
    '事实主张可追溯到证据，且来源在正文中可见',
    'high',
    evidenceProblems.length ? 'fail' : 'pass',
    evidenceProblems.length
      ? evidenceProblems
      : [
          `${evidences.length} 条证据、${factClaims.length} 条事实主张均有 evidenceId；${externalLinks.length} 个外部链接`,
          ...(missingLicense.length ? [`缺 licenseNote: ${missingLicense.length}`] : []),
        ],
    '在正文中给出 source 引用，并保留证据记录与访问日期',
  );
  add(
    'GEO-002L',
    'evidence',
    '每条证据有许可证说明与来源 URL',
    'medium',
    evidences.every((e) => Boolean(e.licenseNote?.trim()) && Boolean(e.sourceUrl))
      ? 'pass'
      : 'fail',
    evidences.every((e) => Boolean(e.licenseNote?.trim()) && Boolean(e.sourceUrl))
      ? [`${evidences.length} 条证据均有 licenseNote 与 sourceUrl`]
      : ['存在缺 licenseNote 或 sourceUrl 的证据记录'],
    '为每条外部证据登记许可说明；来源不明素材不得使用',
  );

  // ---- GEO-003: distinctive value ------------------------------------------
  const toolPages = snapshot.pages.filter((p) => {
    const s = spec.pages.find((x) => x.slug === p.urlPath);
    return s?.pageType === 'tool';
  });
  const toolWithForm = toolPages.filter((p) => p.formCount >= 1 && p.inputCount >= 4);
  const distinctiveProblems: string[] = [];
  if (toolPages.length === 0) distinctiveProblems.push('未找到工具页');
  if (toolPages.length > 0 && toolWithForm.length === 0) distinctiveProblems.push('工具页没有可交互表单或输入控件不足');
  if (spec.features.length === 0) distinctiveProblems.push('没有 feature spec');
  add(
    'GEO-003',
    'distinctive',
    '存在可实际使用的工具/原创功能（不是关键词落地页）',
    'high',
    distinctiveProblems.length ? 'fail' : 'pass',
    distinctiveProblems.length
      ? distinctiveProblems
      : [`工具页 ${toolPages.map((p) => p.urlPath).join(', ')} 含 ${toolWithForm[0]?.formCount} 个表单、${toolWithForm[0]?.inputCount} 个输入控件`],
    '实现真实可算的工具，输入输出与公式可验证',
  );

  // ---- GEO-004: semantic structure -----------------------------------------
  const weakStructure = core.filter((p) => p.h2.length < 2).map((p) => `${p.urlPath} h2=${p.h2.length}`);
  const hasTableOrList = indexable.some((p) => /<table/i.test(p.html) || /<ul|<ol/i.test(p.html));
  add(
    'GEO-004',
    'structure',
    '语义结构清晰：H1 → H2 → 列表/表格',
    'medium',
    weakStructure.length || !hasTableOrList ? 'fail' : 'pass',
    weakStructure.length ? weakStructure : [hasTableOrList ? '核心页均有 2+ H2，站内有列表/表格' : '站内缺列表/表格'],
    '使用清晰的 H2/H3、列表与表格呈现定义和例子',
  );

  // ---- GEO-005: author / operator / contact --------------------------------
  const pageTypeOf = (urlPath: string) => spec.pages.find((s) => s.slug === urlPath)?.pageType;
  const aboutPages = snapshot.pages.filter((p) => pageTypeOf(p.urlPath) === 'about');
  const contactPages = snapshot.pages.filter((p) => pageTypeOf(p.urlPath) === 'contact');
  const operatorInAbout = Boolean(
    operator && aboutPages.length > 0 && aboutPages.every((p) => p.mainText.includes(operator.name)),
  );
  const operatorInFooter = Boolean(operator && snapshot.pages.some((p) => p.html.includes(operator.name)));
  const contactUrlVisible = Boolean(
    operator?.contactUrl && contactPages.length > 0 && contactPages.every((p) => p.html.includes(operator.contactUrl)),
  );
  const authorProblems: string[] = [];
  if (!operator) authorProblems.push('SiteSpec 缺 operator');
  if (!operatorInAbout) authorProblems.push('About 页未出现 operator 名称');
  if (!operatorInFooter) authorProblems.push('站内页面未出现 operator 名称');
  if (!contactUrlVisible) authorProblems.push('Contact 页未出现 contactUrl');
  add(
    'GEO-005',
    'evidence',
    '作者/运营主体/联系方式真实可见',
    'high',
    authorProblems.length ? 'fail' : 'pass',
    authorProblems.length
      ? authorProblems
      : [`运营主体：${operator?.name}；About、首页、Contact 均可验证`],
    '在 About、Contact 与页脚写明真实运营主体和单一联系方式',
  );

  // ---- GEO-006: freshness ---------------------------------------------------
  const missingDates = indexable.filter((p) => p.timeCount === 0 && !/dateModified/.test(p.html)).map((p) => p.urlPath);
  add(
    'GEO-006',
    'structure',
    '页面有可验证的更新/复核日期',
    'medium',
    missingDates.length ? 'fail' : 'pass',
    missingDates.length ? missingDates : ['所有可索引页都有 <time> 或 dateModified'],
    '在页面和 JSON-LD 中显示真实的 last reviewed 日期',
  );

  // ---- GEO-007: technical accessibility for AI/search crawlers -------------
  const robots = snapshot.robotsTxt ?? '';
  const oaiAllowed = config.robots_policy.allow_oai_searchbot;
  const oaiBlockPresent = /user-agent:\s*OAI-SearchBot/i.test(robots);
  const oaiGroup = parseRobotsTxt(robots).find((g) => g.agents.includes('oai-searchbot'));
  const oaiDisallowed = Boolean(
    oaiGroup &&
      oaiGroup.rules.some((r) => r.type === 'disallow' && r.value === '/') &&
      !oaiGroup.rules.some((r) => r.type === 'allow' && r.value === '/'),
  );
  const canonicalsOk = indexable.every((p) => Boolean(p.canonical));
  const technicalProblems: string[] = [];
  if (oaiAllowed && oaiDisallowed) technicalProblems.push('OAI-SearchBot 被禁止但策略允许');
  if (!snapshot.sitemapXml) technicalProblems.push('缺 sitemap.xml');
  if (!canonicalsOk) technicalProblems.push('存在无 canonical 的可索引页');
  if (indexable.some((p) => p.isNoindex)) technicalProblems.push('有可索引页被 noindex');
  add(
    'GEO-007',
    'technical',
    '可抓取、可索引，AI 搜索爬虫策略独立',
    'high',
    technicalProblems.length ? 'fail' : 'pass',
    technicalProblems.length
      ? technicalProblems
      : [
          `OAI-SearchBot ${oaiBlockPresent ? '显式允许' : '按 * 允许'}，GPTBot 策略=${config.robots_policy.allow_gptbot ? '允许' : '禁止'}`,
          'sitemap 存在，可索引页 canonical 完整',
        ],
    '按项目策略分别配置 OAI-SearchBot 与 GPTBot，并保留 sitemap/canonical',
  );

  // ---- GEO-008: no false AI-ranking claims ---------------------------------
  const misleading = /(guaranteed\s+(#?1|first|top|ranking)|will\s+be\s+(cited|ranked)|guaranteed\s+to\s+rank|AI\s+search\s+ranking\s+tag)/i;
  const misleadingHits = indexable.filter((p) => misleading.test(p.mainText)).map((p) => p.urlPath);
  add(
    'GEO-008',
    'qa',
    '没有“保证被 AI 引用/排名”的误导性宣称',
    'high',
    misleadingHits.length ? 'fail' : 'pass',
    misleadingHits.length ? misleadingHits : ['未发现保证收录/排名/引用的措辞'],
    '删除任何关于排名、收录或 AI 引用的保证性承诺',
  );

  // ---- GEO-009: structured data matches visible content --------------------
  const ldIssues: string[] = [];
  for (const p of indexable) {
    const faqBlocks = p.jsonLd
      .filter((b) => b.parsed)
      .flatMap((b) => (Array.isArray(b.parsed) ? b.parsed : [b.parsed]))
      .filter((x) => (x as Record<string, unknown>)?.['@type'] === 'FAQPage');
    if (faqBlocks.length) {
      const questionCount = faqBlocks.reduce((n, b) => {
        const main = (b as Record<string, unknown>).mainEntity;
        return n + (Array.isArray(main) ? main.length : 0);
      }, 0);
      if (questionCount !== p.detailsCount) {
        ldIssues.push(`${p.urlPath} FAQPage ${questionCount} 问 vs 可见 FAQ ${p.detailsCount} 条`);
      }
    }
    if (/aggregateRating|"@type"\s*:\s*"Review"/i.test(p.html)) ldIssues.push(`${p.urlPath} 出现 aggregateRating/Review`);
  }
  add(
    'GEO-009',
    'structure',
    '结构化数据只描述可见内容（FAQ 数一致，无虚假评分）',
    'high',
    ldIssues.length ? 'fail' : 'pass',
    ldIssues.length ? ldIssues : ['FAQPage 的问数与页面可见 <details> 一致；无 aggregateRating/Review'],
    '只对可见 FAQ 输出 FAQPage，不添加虚假评分',
  );

  const result = buildAuditResult('geo', checks, {
    summary:
      'GEO 内部质量诊断（不是外部排名或引用保证）：评估问题回答、证据、原创价值、结构与可访问性。',
  });

  const scoreCat = (cat: GeoCategory): number =>
    scoreAuditChecks(checks.filter((c) => categories[c.id] === cat));
  const citation = scoreCat('qa');
  const evidence = scoreCat('evidence');
  const distinctive = scoreCat('distinctive');
  const structure = scoreCat('structure');
  const technical = scoreCat('technical');
  const weighted = Math.round(
    (citation * 0.25 + evidence * 0.25 + distinctive * 0.25 + structure * 0.15 + technical * 0.1) * 100,
  ) / 100;
  result.score = weighted;
  result.metrics = {
    ...result.metrics,
    citation_readiness: citation,
    evidence_quality: evidence,
    distinctive_value: distinctive,
    semantic_structure: structure,
    technical_accessibility: technical,
    weights: { citation: 0.25, evidence: 0.25, distinctive: 0.25, structure: 0.15, technical: 0.1 },
  };
  return result;
}
