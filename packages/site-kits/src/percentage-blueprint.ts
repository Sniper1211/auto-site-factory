import {
  SiteSpecSchema,
  type Claim,
  type DataInventoryItem,
  type EvidenceRecord,
  type PageSpec,
  type SiteSpec,
} from '@asf/contracts';
import { DEFAULT_ROBOTS_POLICY } from './defaults';

export const PERCENTAGE_EVIDENCE_IDS = {
  mathIsFun: '11111111-1111-4111-8111-111111111111',
  wikipedia: '22222222-2222-4222-8222-222222222222',
  selfAudit: '33333333-3333-4333-8333-333333333333',
} as const;

export const REVIEWED_AT = '2026-12-18';

export interface PercentageCalculatorContext {
  projectSlug: string;
  siteName?: string;
  primaryKeyword: string;
  locale?: string;
  targetCountries?: string[];
  operatorName: string;
  contactUrl: string;
  contactEmail?: string;
  baseUrl?: string;
  reviewedAt?: string;
  robotsPolicy?: SiteSpec['robotsPolicy'];
}

function page(input: Omit<PageSpec, 'locale' | 'indexingPolicy' | 'evidence' | 'targetKeywords'> & Partial<PageSpec>): PageSpec {
  return {
    locale: 'en',
    indexingPolicy: 'index',
    evidence: [],
    targetKeywords: [],
    ...input,
  } as PageSpec;
}

export function buildPercentageCalculatorSpec(ctx: PercentageCalculatorContext): SiteSpec {
  const e1 = {
    evidenceId: PERCENTAGE_EVIDENCE_IDS.mathIsFun,
    supportsClaim: 'Introduces percent as “per hundred” and the standard percentage calculations.',
  };
  const e2 = {
    evidenceId: PERCENTAGE_EVIDENCE_IDS.wikipedia,
    supportsClaim: 'Defines percentage and distinguishes percentage points from relative change.',
  };
  const e3 = {
    evidenceId: PERCENTAGE_EVIDENCE_IDS.selfAudit,
    supportsClaim: 'Records the first-party source review showing no cookies, analytics, or ads.',
  };

  const evidences: EvidenceRecord[] = [
    {
      id: PERCENTAGE_EVIDENCE_IDS.mathIsFun,
      sourceType: 'reference',
      sourceTitle: 'Introduction to Percents',
      sourceUrl: 'https://www.mathsisfun.com/percentage.html',
      publisher: 'Math is Fun',
      accessedAt: ctx.reviewedAt ?? REVIEWED_AT,
      supportsClaim: 'Percent means per hundred and introduces the three standard percentage calculations.',
      licenseNote: 'Used as a source for definitions and formulas only; no source text copied.',
      reliabilityLevel: 'medium',
    },
    {
      id: PERCENTAGE_EVIDENCE_IDS.wikipedia,
      sourceType: 'reference',
      sourceTitle: 'Percentage',
      sourceUrl: 'https://en.wikipedia.org/wiki/Percentage',
      publisher: 'Wikipedia',
      accessedAt: ctx.reviewedAt ?? REVIEWED_AT,
      supportsClaim: 'Defines percentage and explains percentage points and relative change.',
      licenseNote: 'Used as a source for definitions only; no article text copied.',
      reliabilityLevel: 'medium',
    },
    {
      id: PERCENTAGE_EVIDENCE_IDS.selfAudit,
      sourceType: 'self_measured',
      sourceTitle: 'Source and network review of Percent Calc',
      sourceUrl: ctx.contactUrl,
      publisher: 'Percent Calc',
      accessedAt: ctx.reviewedAt ?? REVIEWED_AT,
      supportsClaim:
        'First-party code review confirms the site loads no analytics, advertising, or external scripts and sets no cookies.',
      licenseNote: 'First-party observation recorded by the operator.',
      reliabilityLevel: 'high',
    },
  ];

  const claims: Claim[] = [
    {
      id: 'claim-percent-definition',
      text: 'Percent means per hundred: 15% equals 15/100 or 0.15.',
      pageSlug: '/guides/what-is-a-percentage',
      evidenceIds: [PERCENTAGE_EVIDENCE_IDS.mathIsFun, PERCENTAGE_EVIDENCE_IDS.wikipedia],
      kind: 'fact',
    },
    {
      id: 'claim-percent-of',
      text: 'To find X percent of Y, multiply Y by X and divide by 100.',
      pageSlug: '/percentage-calculator',
      evidenceIds: [PERCENTAGE_EVIDENCE_IDS.mathIsFun],
      kind: 'calculation',
    },
    {
      id: 'claim-percent-change',
      text: 'Percentage change equals (new − old) ÷ old × 100.',
      pageSlug: '/guides/percentage-change',
      evidenceIds: [PERCENTAGE_EVIDENCE_IDS.mathIsFun, PERCENTAGE_EVIDENCE_IDS.wikipedia],
      kind: 'calculation',
    },
    {
      id: 'claim-percentage-points',
      text: 'A move from 10% to 12% is 2 percentage points and a 20% relative increase.',
      pageSlug: '/guides/percentage-change',
      evidenceIds: [PERCENTAGE_EVIDENCE_IDS.wikipedia],
      kind: 'calculation',
    },
    {
      id: 'claim-no-tracking',
      text: 'Percent Calc collects no personal data and uses no cookies, analytics, or advertising.',
      pageSlug: '/privacy',
      evidenceIds: [PERCENTAGE_EVIDENCE_IDS.selfAudit],
      kind: 'fact',
    },
  ];

  const dataInventory: DataInventoryItem[] = [
    {
      category: 'server_logs',
      collected: true,
      purpose: 'Hosting provider processes standard request logs to serve the site and prevent abuse.',
      thirdParty: 'Vercel',
      policyUrl: 'https://vercel.com/legal/privacy-policy',
    },
    { category: 'cookies', collected: false, purpose: 'No cookies are set.' },
    { category: 'analytics', collected: false, purpose: 'No analytics scripts are loaded.' },
    { category: 'advertising', collected: false, purpose: 'No advertising scripts or identifiers are loaded.' },
    { category: 'form_submissions', collected: false, purpose: 'There is no contact form or account system.' },
  ];

  const pagesEn: PageSpec[] = [
    page({
      slug: '/',
      pageType: 'home',
      title: 'Percentage Calculator — Solve Percent Problems Fast',
      metaDescription:
        'Use a free percentage calculator to find X% of Y, work out what percent one number is of another, and measure percentage change with the formula shown.',
      h1: 'Work out any percentage in seconds',
      userIntent: 'Understand what the site offers and reach the percentage calculator in one click.',
      uniqueValue: 'A plain-language overview that links the three percentage questions to worked examples.',
      primaryKeyword: 'percentage calculator',
      targetKeywords: ['percentage calculator', 'percent of a number'],
      schemaTypes: ['WebSite'],
    }),
    page({
      slug: '/percentage-calculator',
      pageType: 'tool',
      title: 'Percentage Calculator: Three Ways to Solve Percent',
      metaDescription:
        'Calculate a percentage of a number, find what percent one value is of another, or get percentage increase and decrease. See the formula and steps.',
      h1: 'Solve a percentage problem',
      userIntent: 'Compute a percentage answer quickly and check which formula was used.',
      uniqueValue: 'Three labelled calculators in one page, each showing its formula, worked check, and edge-case error.',
      primaryKeyword: 'percentage calculator',
      targetKeywords: ['percentage calculator', 'what percent is x of y', 'percentage change calculator'],
      schemaTypes: ['WebApplication', 'FAQPage'],
      evidence: [e1],
    }),
    page({
      slug: '/guides/percentage-change',
      pageType: 'guide',
      title: 'Percentage Increase and Decrease, Explained',
      metaDescription:
        'Learn the percentage change formula with worked examples, common mistakes to avoid, and a calculator that shows every step of the answer.',
      h1: 'How percentage change works',
      userIntent: 'Learn how to measure an increase or decrease between two values without mixing up the base.',
      uniqueValue: 'Worked rises and falls plus the percent-versus-percentage-point distinction and four named pitfalls.',
      targetKeywords: ['percentage change formula', 'percent increase calculator'],
      schemaTypes: ['Article'],
      evidence: [e1, e2],
    }),
    page({
      slug: '/guides/what-is-a-percentage',
      pageType: 'guide',
      title: 'What Is a Percentage? A Plain-English Guide',
      metaDescription:
        'Percent means per hundred. Learn how to turn percentages into decimals and fractions, with examples, a conversion table, and the definition in context.',
      h1: 'What does percent mean?',
      userIntent: 'Understand percent as a fraction of 100 and convert between percentages, decimals, and fractions.',
      uniqueValue: 'A conversion table, three everyday questions, and an explanation of percentages above 100 and below zero.',
      targetKeywords: ['what is a percentage', 'percent definition'],
      schemaTypes: ['Article'],
      evidence: [e1, e2],
    }),
    page({
      slug: '/about',
      pageType: 'about',
      title: 'About Percent Calc — Who Runs This Tool',
      metaDescription:
        'Learn who maintains Percent Calc, why this free percentage calculator exists, how its answers are tested, and how to report a mistake or suggest a change.',
      h1: 'About Percent Calc',
      userIntent: 'Check who operates the site, how the answers are checked, and what the editorial policy is.',
      uniqueValue: 'Named operator, public test process, review date, and an honest statement of what the site does not do.',
      schemaTypes: ['WebPage'],
    }),
    page({
      slug: '/contact',
      pageType: 'contact',
      title: 'Contact Percent Calc — Report a Problem',
      metaDescription:
        'Report a calculation error, suggest a guide, or raise a privacy question. Find the public issue tracker and the details we ask you to include.',
      h1: 'Contact us without a form',
      userIntent: 'Find a real way to report a problem or ask a privacy question without submitting personal data.',
      uniqueValue: 'A single public issue tracker with the exact details needed to reproduce a calculation report.',
      schemaTypes: ['WebPage'],
    }),
    page({
      slug: '/privacy',
      pageType: 'privacy',
      title: 'Privacy Policy — Percent Calc',
      metaDescription:
        'How Percent Calc handles information: no accounts, no cookies, no analytics, and no advertising scripts. Read what the hosting provider processes.',
      h1: 'Privacy policy',
      userIntent: 'Check what data the site collects, what third parties are involved, and what rights visitors have.',
      uniqueValue: 'A concrete data inventory: no cookies or analytics, a named hosting processor, and a review date.',
      schemaTypes: ['WebPage'],
      evidence: [e3],
    }),
    page({
      slug: '/terms',
      pageType: 'terms',
      title: 'Terms of Use — Percent Calc',
      metaDescription:
        'The rules for using Percent Calc: informational results, no financial or legal advice, no warranty, acceptable use, and how changes to these terms work.',
      h1: 'Terms of use',
      userIntent: 'Understand the limits of the calculator, acceptable use, and the terms attached to the pages.',
      uniqueValue: 'Plain-language scope, warranty, acceptable-use, and change clauses written for this specific tool.',
      schemaTypes: ['WebPage'],
    }),
    page({
      slug: '/changelog',
      pageType: 'changelog',
      title: 'Changelog — Percent Calc',
      metaDescription:
        'Follow the changes to Percent Calc: launch notes, calculator improvements, corrected examples, and accessibility updates with dates for each entry.',
      h1: 'Changelog',
      userIntent: 'See dated changes to the calculator and its pages.',
      uniqueValue: 'A dated record of this release with links to the calculator, guides, and review checks.',
      schemaTypes: ['WebPage'],
    }),
  ];

  // Simplified Chinese is bundled with every generated site; English stays primary
  // at the root and Chinese lives under /zh. Human-written copy for these slugs
  // lives in percent-content-zh.ts.
  const pagesZh: PageSpec[] = [
    page({
      slug: '/zh',
      pageType: 'home',
      locale: 'zh-CN',
      title: '百分比计算器 — 快速解决百分比问题',
      metaDescription:
        '使用免费的百分比计算器，求一个数的百分之几、一个数占另一个数的百分比，以及两个数值之间的百分比增减。每一步显示所用公式，结果可自行验算，无需注册，没有广告。',
      h1: '几秒钟算出任何百分比',
      userIntent: '了解网站用途，并一步进入百分比计算器。',
      uniqueValue: '用通俗的中文概述三种百分比问题并给出可验算的例子，同时提供进入计算器和指南的直接入口。',
      primaryKeyword: '百分比计算器',
      targetKeywords: ['百分比计算器', '百分数计算'],
      schemaTypes: ['WebSite'],
    }),
    page({
      slug: '/zh/percentage-calculator',
      pageType: 'tool',
      locale: 'zh-CN',
      title: '百分比计算器：三种百分比问题一次解决',
      metaDescription:
        '三种常见百分比计算同页完成：求一个数的百分之几、已知部分求占比，以及两个数值之间的增减。输入数字即得答案，同时给出公式和验算例子，整体为零等边界情况会明确提示。',
      h1: '解决你的百分比计算问题',
      userIntent: '快速计算百分比并核对每一步使用的公式。',
      uniqueValue: '同一页面提供三个带中文标签的计算表单，每个都显示公式、例题和边界情况说明。',
      primaryKeyword: '百分比计算器',
      targetKeywords: ['百分比计算器', '百分比变化计算器', '占比计算'],
      schemaTypes: ['WebApplication', 'FAQPage'],
      evidence: [e1],
    }),
    page({
      slug: '/zh/guides/percentage-change',
      pageType: 'guide',
      locale: 'zh-CN',
      title: '百分比增减怎么算？公式、例题与常见错误',
      metaDescription:
        '用公式和例题讲清百分比增减：先求新旧数值之差，再除以原值乘以 100。文章解释增减为何不对称、百分比和百分点的区别，以及起点为零时的处理方式，并附计算器链接。',
      h1: '百分比变化是怎么计算的',
      userIntent: '学会计算两个数值之间的增减幅度，并选对基数。',
      uniqueValue: '中文讲解增长与下降的不对称、百分比与百分点的区别，以及四个常见错误和自查方法。',
      targetKeywords: ['百分比变化公式', '百分比增减'],
      schemaTypes: ['Article'],
      evidence: [e1, e2],
    }),
    page({
      slug: '/zh/guides/what-is-a-percentage',
      pageType: 'guide',
      locale: 'zh-CN',
      title: '什么是百分比？一份通俗易懂的入门指南',
      metaDescription:
        '百分比表示把一个整体平均分成一百份后取其中几份。本文用通俗中文解释百分号的含义、百分比与小数分数的转换，并给出换算表和三个生活例题，帮助你举一反三。',
      h1: '百分比到底是什么意思？',
      userIntent: '理解百分比的含义并在百分比、小数、分数之间转换。',
      uniqueValue: '包含中文换算表、三个日常例题、倒推整体的自查方法，以及大于 100% 和负数百分比的解释。',
      targetKeywords: ['什么是百分比', '百分数定义'],
      schemaTypes: ['Article'],
      evidence: [e1, e2],
    }),
    page({
      slug: '/zh/about',
      pageType: 'about',
      locale: 'zh-CN',
      title: '关于 Percent Calc — 这个工具由谁维护',
      metaDescription:
        '了解 Percent Calc 由谁维护、为什么建立这个免费百分比计算器、如何用单元测试检查答案，以及发现错误时怎样通过公开问题页面提交报告。本站的编辑原则和复核日期也列在本页。',
      h1: '关于 Percent Calc',
      userIntent: '了解网站由谁维护、如何验证计算结果和编辑原则。',
      uniqueValue: '公开运营主体、单元测试流程、复核日期，并说明本站不提供哪些类型的建议。',
      schemaTypes: ['WebPage'],
    }),
    page({
      slug: '/zh/contact',
      pageType: 'contact',
      locale: 'zh-CN',
      title: '联系 Percent Calc — 报告计算问题',
      metaDescription:
        '反馈计算错误、提出指南选题或咨询隐私问题。本页给出公开问题页面入口，并说明报告计算错误时需要附上的页面地址、输入数字和预期结果。本站不设联系表单，也不收集个人信息。',
      h1: '不用表单也能联系我们',
      userIntent: '找到可用的公开联系渠道并知道如何描述计算问题。',
      uniqueValue: '给出公开问题页面链接、复现计算问题所需的信息，以及不设联系表单的隐私说明。',
      schemaTypes: ['WebPage'],
    }),
    page({
      slug: '/zh/privacy',
      pageType: 'privacy',
      locale: 'zh-CN',
      title: '隐私政策 — Percent Calc',
      metaDescription:
        'Percent Calc 如何处理信息：没有账号，不设置 Cookie，不使用统计或广告脚本。本页说明 Vercel 托管的标准访问日志、哪些数据我们完全不收集，以及如何联系我们。',
      h1: '隐私政策',
      userIntent: '了解本站收集与不收集哪些数据，以及第三方服务。',
      uniqueValue: '用中文列出数据清单：无 Cookie、无统计、无广告，并点名托管服务商 Vercel 及其日志处理方式。',
      schemaTypes: ['WebPage'],
      evidence: [e3],
    }),
    page({
      slug: '/zh/terms',
      pageType: 'terms',
      locale: 'zh-CN',
      title: '使用条款 — Percent Calc',
      metaDescription:
        '使用 Percent Calc 的规则：结果仅供参考，不构成财务、法律或医疗建议，本站不作任何形式的保证。条款说明可接受的使用方式、免责声明以及条款变更的通知方式，请仔细阅读。',
      h1: '使用条款',
      userIntent: '了解使用本站的规则、免责声明和可接受的使用方式。',
      uniqueValue: '用平实中文写明参考用途、不作保证、可接受使用和条款变更方式，针对本计算器工具而写。',
      schemaTypes: ['WebPage'],
    }),
    page({
      slug: '/zh/changelog',
      pageType: 'changelog',
      locale: 'zh-CN',
      title: '更新日志 — Percent Calc',
      metaDescription:
        '查看 Percent Calc 的变化记录：首次发布时间、计算器改进、例题更正与无障碍更新。每条更新都标注日期，并链接到对应的百分比计算器和指南，方便了解最近的改动。',
      h1: '更新日志',
      userIntent: '查看计算器与页面的带日期变更记录。',
      uniqueValue: '记录首次发布时的功能、指南、法律页面和无障碍复核，并链接到相关中文页面。',
      schemaTypes: ['WebPage'],
    }),
  ];

  const pages: PageSpec[] = [...pagesEn, ...pagesZh];

  const candidate: SiteSpec = {
    projectSlug: ctx.projectSlug,
    siteName: ctx.siteName ?? 'Percent Calc',
    siteType: 'calculator',
    framework: 'astro',
    primaryLocale: ctx.locale ?? 'en',
    supportedLocales: Array.from(new Set([ctx.locale ?? 'en', 'zh-CN'])),
    targetCountries: ctx.targetCountries ?? ['US'],
    audience:
      'English-speaking students, shoppers, and office workers who need a quick, reliable percentage answer without installing an app.',
    userProblem:
      'People need to answer “what is X% of Y” or “what percent is this” quickly, see why the answer is right, and avoid mixing up the base.',
    valueProposition:
      'A free, no-signup percentage calculator that shows the formula and steps for three common percent questions, with plain-language guides and keyboard-accessible controls.',
    riskProfile: 'low',
    features: [
      {
        id: 'percentage-calculator',
        name: 'Three-mode percentage calculator',
        description:
          'A keyboard-accessible client-side calculator for X% of Y, X is what percent of Y, and percentage change, showing the formula and a plain result.',
        inputs: [
          { name: 'percent', type: 'number', required: true },
          { name: 'value', type: 'number', required: true },
          { name: 'part', type: 'number', required: true },
          { name: 'whole', type: 'number', required: true },
          { name: 'from', type: 'number', required: true },
          { name: 'to', type: 'number', required: true },
        ],
        outputs: [
          { name: 'result', type: 'number | null' },
          { name: 'error', type: 'string | null' },
        ],
        testCases: [
          { input: { mode: 'percent-of', percent: 15, value: 200 }, expected: 30 },
          { input: { mode: 'what-percent', part: 30, whole: 200 }, expected: 15 },
          { input: { mode: 'percent-change', from: 200, to: 250 }, expected: 25 },
          { input: { mode: 'what-percent', part: 5, whole: 0 }, expected: null },
        ],
        blueprint: 'percentage-calculator',
      },
    ],
    pages,
    monetization: ['none'],
    requiredDisclosures: [
      'The site loads no advertising, analytics, or affiliate links; there are no sponsorships to disclose.',
    ],
    acceptanceTests: [
      'Enter 15 and 200 in the “X% of Y” form; the visible result must be “30”.',
      'At a 375px viewport a user can calculate 20% of 80 and see “16”.',
      'The homepage and calculator return 200, have one H1, and expose a self-referencing canonical URL.',
      'About, Contact, Privacy, and Terms are reachable from the footer of every page.',
      'Every English page has a Chinese counterpart under /zh, hreflang alternates are present, and the language switch leads to the translated page.',
      'The Chinese calculator page returns a correct result for 15% of 200 (= 30) and shows Chinese UI text.',
    ],
    operator: {
      name: ctx.operatorName,
      contactUrl: ctx.contactUrl,
      contactEmail: ctx.contactEmail,
      country: ctx.targetCountries?.[0] ?? 'US',
      about: 'Maintained as the first end-to-end demonstration of the Auto Site Factory production pipeline.',
    },
    baseUrl: ctx.baseUrl ?? 'http://localhost:4321',
    toolBlueprint: 'percentage-calculator',
    dataInventory,
    robotsPolicy: ctx.robotsPolicy ?? DEFAULT_ROBOTS_POLICY,
    claims,
    evidences,
  };

  return SiteSpecSchema.parse(candidate);
}
