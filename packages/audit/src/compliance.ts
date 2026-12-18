import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import type { AuditCheck, AuditResult, ProjectConfig, SiteSpec } from '@asf/contracts';
import type { SiteSnapshot } from './snapshot';
import { buildAuditResult, listEvidence, makeCheck } from './scoring';

export interface ComplianceAuditContext {
  snapshot: SiteSnapshot;
  spec: SiteSpec;
  config: ProjectConfig;
}

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/\bsk-[A-Za-z0-9_-]{20,}\b/, 'api_key sk-*'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/, 'github token'],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/, 'github fine-grained token'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'aws access key'],
  [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'private key'],
  [/SUPABASE_SERVICE_ROLE_KEY\s*=\s*\S+/, 'service role env'],
  [/DATABASE_URL\s*=\s*postgres/, 'database url env'],
  [/\bservice_role\b[^\n]{0,40}\beyJ/, 'service role jwt'],
];

async function walk(dir: string, prefix = ''): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const entry of entries) {
    if (['node_modules', '.astro', '.git'].includes(entry.name)) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await walk(path.join(dir, entry.name), rel)));
    else out.push(rel);
  }
  return out;
}

const TEXT_EXT = /\.(html|htm|xml|txt|js|mjs|cjs|css|json|svg|ts|tsx|astro|md|csv)$/i;

export async function scanFilesForSecrets(siteDir: string): Promise<string[]> {
  const findings: string[] = [];
  const files = await walk(siteDir);
  const envSecrets = [
    process.env.LLM_API_KEY,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.SUPABASE_ANON_KEY,
    process.env.GITHUB_TOKEN,
    process.env.VERCEL_TOKEN,
    process.env.DATABASE_URL,
  ].filter((v): v is string => Boolean(v && v.length >= 12));

  for (const rel of files) {
    if (!TEXT_EXT.test(rel)) continue;
    let text: string;
    try {
      text = await readFile(path.join(siteDir, rel), 'utf8');
    } catch {
      continue;
    }
    for (const [pattern, label] of SECRET_PATTERNS) {
      if (pattern.test(text)) findings.push(`${rel}: ${label}`);
    }
    for (const value of envSecrets) {
      if (text.includes(value)) findings.push(`${rel}: env secret value leaked`);
    }
  }
  return findings;
}

export async function runComplianceAudit(ctx: ComplianceAuditContext): Promise<AuditResult> {
  const { snapshot, spec } = ctx;
  const checks: AuditCheck[] = [];
  const add = (
    id: string,
    title: string,
    severity: AuditCheck['severity'],
    status: AuditCheck['status'],
    evidence: string[],
    remediation?: string,
  ) => checks.push(makeCheck(id, title, severity, status, evidence, remediation));

  const pageByPath = new Map(snapshot.pages.map((p) => [p.urlPath, p]));
  const indexable = snapshot.pages.filter((p) => !p.isNoindex);
  const allText = indexable.map((p) => p.mainText).join('\n').toLowerCase();
  const pageTypeOf = (urlPath: string) => spec.pages.find((s) => s.slug === urlPath)?.pageType;
  const privacyPages = snapshot.pages.filter((p) => pageTypeOf(p.urlPath) === 'privacy');
  const termsPages = snapshot.pages.filter((p) => pageTypeOf(p.urlPath) === 'terms');
  const contactPages = snapshot.pages.filter((p) => pageTypeOf(p.urlPath) === 'contact');

  // ---- COM-001 operator identity -------------------------------------------
  const operator = spec.operator;
  const opIssues: string[] = [];
  if (!operator?.name) opIssues.push('缺 operator.name');
  if (!operator?.contactUrl) opIssues.push('缺 operator.contactUrl');
  if (operator && !allText.includes(operator.name.toLowerCase())) opIssues.push('页面文本未出现 operator.name');
  if (operator?.contactUrl && !allText.includes(operator.contactUrl.toLowerCase())) opIssues.push('页面文本未出现 contactUrl');
  add(
    'COM-001',
    '运营主体与联系方式真实可查',
    'critical',
    opIssues.length ? 'fail' : 'pass',
    opIssues.length ? opIssues : [`operator=${operator!.name}`, `contact=${operator!.contactUrl}`],
    '补齐运营主体、单一联系方式；缺失时禁止发布',
  );

  // ---- COM-002 privacy policy ------------------------------------------------
  const privacyProblems: string[] = [];
  if (privacyPages.length === 0) privacyProblems.push('缺 /privacy 页面');
  for (const page of privacyPages) {
    if (page.mainText.length < 300) privacyProblems.push(`${page.urlPath} 正文仅 ${page.mainText.length} 字符`);
    if (!/cookie/i.test(page.mainText)) privacyProblems.push(`${page.urlPath} 未说明 Cookie`);
    if (!/contact|issue|联系/i.test(page.mainText)) privacyProblems.push(`${page.urlPath} 未说明联系方式`);
    if (spec.dataInventory.some((d) => d.collected) && !/vercel|hosting|host|托管/i.test(page.mainText)) {
      privacyProblems.push(`${page.urlPath} 有收集数据但未说明服务商`);
    }
    if (!/privacy|隐私/i.test(page.mainText)) privacyProblems.push(`${page.urlPath} 正文未提及隐私`);
  }
  add(
    'COM-002',
    '隐私政策真实、可执行、覆盖数据流',
    'high',
    privacyProblems.length ? 'fail' : 'pass',
    privacyProblems.length
      ? privacyProblems
      : [`${privacyPages.length} 个语言版本 privacy 均覆盖 Cookie/服务商/联系方式（最短 ${Math.min(...privacyPages.map((p) => p.mainText.length))} 字符）`],
    '根据 data inventory 写清收集、Cookie、第三方服务与联系方式',
  );

  // ---- COM-003 terms / contact pages -----------------------------------------
  const expectedTerms = spec.pages.filter((p) => p.pageType === 'terms');
  const expectedContacts = spec.pages.filter((p) => p.pageType === 'contact');
  const missingTerms = expectedTerms.filter((p) => !pageByPath.has(p.slug)).map((p) => p.slug);
  const missingContacts = expectedContacts.filter((p) => !pageByPath.has(p.slug)).map((p) => p.slug);
  add(
    'COM-003',
    'Terms 与 Contact 页面在所有语言版本中存在',
    'high',
    missingTerms.length || missingContacts.length ? 'fail' : 'pass',
    missingTerms.length || missingContacts.length
      ? [...missingTerms.map((s) => `缺 ${s}`), ...missingContacts.map((s) => `缺 ${s}`)]
      : [`${termsPages.length} 个 terms 与 ${contactPages.length} 个 contact 页面均已生成`],
    '按项目所在市场与语言提供条款与联系页面',
  );
  if (contactPages.length > 0) {
    const contactsWithUrl = contactPages.filter(
      (p) => p.anchors.some((a) => a.href === operator?.contactUrl) || p.html.includes(operator?.contactUrl ?? '__none__'),
    );
    add(
      'COM-004',
      'Contact 页给出可执行的公开联系方式',
      'medium',
      contactsWithUrl.length === contactPages.length ? 'pass' : 'fail',
      contactsWithUrl.length === contactPages.length
        ? [`${contactPages.length} 个语言版本的 Contact 页均含 contactUrl`]
        : contactPages.filter((p) => !contactsWithUrl.includes(p)).map((p) => `${p.urlPath} 缺 contactUrl`),
      '在每个语言的 Contact 页给出真实的公开联系渠道',
    );
  }

  // ---- COM-005 data inventory vs actual third parties ------------------------
  const externalScripts: string[] = [];
  for (const p of snapshot.pages) {
    const $ = cheerio.load(p.html);
    $('script[src], link[href], iframe[src]').each((_, el) => {
      const href = $(el).attr('src') ?? $(el).attr('href') ?? '';
      if (/^https?:\/\//i.test(href) && !href.startsWith(snapshot.baseUrl)) externalScripts.push(`${p.urlPath}: ${href}`);
    });
  }
  const inventory = spec.dataInventory ?? [];
  const inventoryProblems: string[] = [];
  if (inventory.length === 0) inventoryProblems.push('dataInventory 为空');
  const collectedThirdParties = inventory.filter((d) => d.collected).map((d) => d.thirdParty).filter(Boolean);
  for (const tp of collectedThirdParties) {
    for (const page of privacyPages) {
      if (!new RegExp(tp!, 'i').test(page.mainText)) inventoryProblems.push(`${page.urlPath} 未提到第三方 ${tp}`);
    }
  }
  if (externalScripts.length > 0 && inventory.every((d) => !d.collected)) {
    inventoryProblems.push(`发现 ${externalScripts.length} 个外部脚本/样式但 dataInventory 称未收集`);
  }
  add(
    'COM-005',
    '数据清单与第三方脚本/服务商披露一致',
    'high',
    inventoryProblems.length ? 'fail' : 'pass',
    inventoryProblems.length
      ? [...inventoryProblems, ...externalScripts.slice(0, 3)]
      : [`dataInventory ${inventory.length} 项；页面外部脚本/样式 ${externalScripts.length} 个`],
    '逐项登记第三方服务与数据流；有外部脚本必须披露并获得同意',
  );

  // ---- COM-006 license evidence & external images ----------------------------
  const missingLicense = (spec.evidences ?? []).filter((e) => !e.licenseNote?.trim());
  const externalImages = indexable.flatMap((p) => p.images.filter((i) => /^https?:\/\//i.test(i.src)).map((i) => `${p.urlPath}: ${i.src}`));
  const brokenAssets = snapshot.missingLocalResources;
  const licenseIssues = [
    ...missingLicense.map((e) => `缺 licenseNote: ${e.id}`),
    ...externalImages,
    ...brokenAssets,
  ];
  add(
    'COM-006',
    '素材来源与许可可追溯，无未授权外链图片',
    'high',
    licenseIssues.length ? 'fail' : 'pass',
    licenseIssues.length ? listEvidence(licenseIssues) : [`${spec.evidences?.length ?? 0} 条证据均有 licenseNote；无外链图片；无缺失本地资源`],
    '未确认许可的素材不得使用；替换为自制/授权素材并登记许可',
  );

  // ---- COM-007 false social proof --------------------------------------------
  const fakeProof = /(trusted\s+by\s+\d|★★★★★|aggregateRating|testimonials?\b|(?:rated|rating)\s+\d(?:\.\d)?\s*(?:\/\s*5|out\s+of\s+5))/i;
  const fakeHits = indexable.filter((p) => fakeProof.test(p.mainText)).map((p) => p.urlPath);
  add(
    'COM-007',
    '无虚构评价、评分或社会证明',
    'high',
    fakeHits.length ? 'fail' : 'pass',
    fakeHits.length ? fakeHits : ['未发现评分/评价/社会证明模板'],
    '删除虚构的用户数、评分与推荐语',
  );

  // ---- COM-008 secret scan ----------------------------------------------------
  const secretFindings = await scanFilesForSecrets(snapshot.siteDir);
  add(
    'COM-008',
    '构建产物与站点源码无密钥泄露',
    'critical',
    secretFindings.length ? 'fail' : 'pass',
    secretFindings.length ? listEvidence(secretFindings) : ['dist 与站点源码中未发现 secret 模式或 env 值'],
    '移除泄露的密钥并轮换；检查生成模板是否引用 env',
  );

  // ---- COM-009 risk profile -----------------------------------------------------
  add(
    'COM-009',
    '风险级别符合自动发布政策',
    'high',
    spec.riskProfile === 'low' ? 'pass' : 'fail',
    [spec.riskProfile === 'low' ? 'risk_profile=low，可走自动质量门禁 + 管理员合并' : `risk_profile=${spec.riskProfile}，需专业人工审查`],
    'medium 及以上需要人工审核；high/critical 禁止自动发布',
  );

  // ---- COM-010 monetization disclosure -----------------------------------------
  const monetized = spec.monetization.some((m) => m !== 'none');
  if (!monetized) {
    add('COM-010', '变现披露: 本站无广告/联盟/订阅', 'medium', 'pass', ['monetization=none，未加载任何广告或联盟脚本']);
  } else {
    const hasDisclosure = spec.requiredDisclosures.length > 0 && /(ad|affiliate|sponsor|广告|联盟)/i.test(allText);
    add(
      'COM-010',
      '变现方式有可见披露',
      'high',
      hasDisclosure ? 'pass' : 'fail',
      hasDisclosure ? [`monetization=${spec.monetization.join(',')}，页面有披露`] : [`monetization=${spec.monetization.join(',')} 但页面无可见披露`],
      '在页面和隐私政策中披露广告/联盟/订阅关系',
    );
  }

  // ---- COM-011 claim/evidence coverage -----------------------------------------
  const evidenceIds = new Set((spec.evidences ?? []).map((e) => e.id));
  const claimIssues = (spec.claims ?? [])
    .filter((c) => c.kind !== 'opinion')
    .filter((c) => c.evidenceIds.length === 0 || c.evidenceIds.some((id) => !evidenceIds.has(id)))
    .map((c) => c.id);
  add(
    'COM-011',
    '非观点性主张均有证据 ID 且可在 evidence 表中解析',
    'high',
    claimIssues.length ? 'fail' : 'pass',
    claimIssues.length ? claimIssues.map((id) => `无证据主张: ${id}`) : [`${(spec.claims ?? []).length} 条 claim 全部有可解析的 evidenceId`],
    '为事实型主张补来源，或把推断标为 inference/opinion',
  );

  // ---- COM-012 policy pages should be substantive ----------------------------
  const policyTooThin = [...privacyPages, ...termsPages].filter((p) => p.wordCount < 150).map((p) => p.urlPath);
  add(
    'COM-012',
    '政策页面不是模板填充（字数与页面内容充足）',
    'medium',
    policyTooThin.length ? 'fail' : 'pass',
    policyTooThin.length ? policyTooThin : [`${privacyPages.length + termsPages.length} 个 policy 页面均不少于 150 词`],
    '按实际数据流与运营主体填写政策，不要只放空模板',
  );

  // ---- COM-013 third-party fonts or undeclared external assets -----------------
  const externalFonts = indexable.flatMap((p) =>
    p.anchors.filter((a) => /fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr|unpkg/i.test(a.href)).map((a) => a.href),
  );
  add(
    'COM-013',
    '无未披露的外部字体/CDN 依赖',
    'medium',
    externalFonts.length ? 'fail' : 'pass',
    externalFonts.length ? listEvidence(externalFonts) : ['页面不依赖外部字体或公共 CDN'],
    '使用自托管字体与本地资产',
  );

  // ---- COM-014 high-risk topic keywords ----------------------------------------
  const keywordBlob = [spec.valueProposition, spec.audience, spec.userProblem, ...spec.pages.map((p) => p.title)]
    .join(' ')
    .toLowerCase();
  const highRiskTerms = /(loan|mortgage|insurance|lawyer|attorney|medical|diagnosis|dosage|casino|gambling|crypto|investment advice|tax filing)/;
  add(
    'COM-014',
    '无未审查的高风险行业内容',
    'medium',
    highRiskTerms.test(keywordBlob) ? 'warning' : 'pass',
    [highRiskTerms.test(keywordBlob) ? `检测到高风险关键词（需人工确认）` : '未检测到金融/医疗/法律等高风险主题'],
    '高风险类别需专业人工审查，不得自动发布',
  );

  const result = buildAuditResult('compliance', checks, {
    metrics: {
      externalScriptCount: externalScripts.length,
      secretFindings: secretFindings.length,
      operator: operator?.name ?? null,
      dataInventoryItems: inventory.length,
    },
    summary: `合规闸门（工程控制，不构成法律意见）：${checks.filter((c) => c.status === 'fail').length} 项失败，${checks.filter((c) => c.status === 'warning').length} 项警告。`,
  });
  return result;
}
