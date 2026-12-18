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
      pageSlug: '/guides/what-is-a-percentage/',
      evidenceIds: [PERCENTAGE_EVIDENCE_IDS.mathIsFun, PERCENTAGE_EVIDENCE_IDS.wikipedia],
      kind: 'fact',
    },
    {
      id: 'claim-percent-of',
      text: 'To find X percent of Y, multiply Y by X and divide by 100.',
      pageSlug: '/percentage-calculator/',
      evidenceIds: [PERCENTAGE_EVIDENCE_IDS.mathIsFun],
      kind: 'calculation',
    },
    {
      id: 'claim-percent-change',
      text: 'Percentage change equals (new − old) ÷ old × 100.',
      pageSlug: '/guides/percentage-change/',
      evidenceIds: [PERCENTAGE_EVIDENCE_IDS.mathIsFun, PERCENTAGE_EVIDENCE_IDS.wikipedia],
      kind: 'calculation',
    },
    {
      id: 'claim-percentage-points',
      text: 'A move from 10% to 12% is 2 percentage points and a 20% relative increase.',
      pageSlug: '/guides/percentage-change/',
      evidenceIds: [PERCENTAGE_EVIDENCE_IDS.wikipedia],
      kind: 'calculation',
    },
    {
      id: 'claim-no-tracking',
      text: 'Percent Calc collects no personal data and uses no cookies, analytics, or advertising.',
      pageSlug: '/privacy/',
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

  const pages: PageSpec[] = [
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
      slug: '/percentage-calculator/',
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
      slug: '/guides/percentage-change/',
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
      slug: '/guides/what-is-a-percentage/',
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
      slug: '/about/',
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
      slug: '/contact/',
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
      slug: '/privacy/',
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
      slug: '/terms/',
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
      slug: '/changelog/',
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

  const candidate: SiteSpec = {
    projectSlug: ctx.projectSlug,
    siteName: ctx.siteName ?? 'Percent Calc',
    siteType: 'calculator',
    framework: 'astro',
    primaryLocale: ctx.locale ?? 'en',
    supportedLocales: [ctx.locale ?? 'en'],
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
