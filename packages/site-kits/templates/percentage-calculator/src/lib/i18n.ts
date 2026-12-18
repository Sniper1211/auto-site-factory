/**
 * Bilingual (English default at root, Simplified Chinese under /zh) UI strings.
 * English stays the primary locale; Chinese is bundled with every generated site.
 */
export type UiLocale = 'en' | 'zh';

export function uiLocale(locale: string): UiLocale {
  return locale.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export function htmlLangFor(locale: string): string {
  return uiLocale(locale) === 'zh' ? 'zh-CN' : 'en';
}

/** English lives at the root; Chinese is prefixed with /zh. */
export function localizedPath(locale: string, path: string): string {
  if (uiLocale(locale) === 'en') return path;
  return path === '/' ? '/zh' : `/zh${path}`;
}

export function counterpartPath(slug: string): string {
  if (slug === '/zh') return '/';
  if (slug.startsWith('/zh/')) return slug.slice(3);
  return slug === '/' ? '/zh' : `/zh${slug}`;
}

const en = {
  skip: 'Skip to content',
  primaryNav: 'Primary',
  nav: {
    calculator: 'Calculator',
    basics: 'Percent basics',
    change: 'Percent change',
    about: 'About',
    contact: 'Contact',
  },
  languageLabel: '中文',
  languageSwitchAria: 'Switch language',
  heroEyebrow: 'Free · No sign-up · No ads',
  heroCtaPrimary: 'Open the percentage calculator',
  heroCtaSecondary: 'Start with the basics',
  toolEyebrow: 'Calculator',
  faqHeading: 'Frequently asked questions',
  lastReviewed: 'Last reviewed',
  eyebrows: {
    guide: 'Guide',
    changelog: 'Changelog',
    about: 'About',
    contact: 'Contact',
    privacy: 'Privacy',
    terms: 'Terms',
    tool: 'Calculator',
  } as Record<string, string>,
  footer: {
    product: 'Product',
    guides: 'Guides',
    company: 'Company',
    legal: 'Legal',
    home: 'Home',
    calculator: 'Percentage calculator',
    whatIs: 'What is a percentage?',
    change: 'Percentage change',
    about: 'About',
    contact: 'Contact',
    changelog: 'Changelog',
    privacy: 'Privacy',
    terms: 'Terms',
    operatedBy: 'Operated by',
    termsLead: 'Calculations are general information — read the',
    termsLink: 'terms of use',
    blurb: 'Free percentage calculator with three modes and plain-language guides.',
  },
  calculator: {
    heading: 'Use the calculator',
    hint: 'All three functions run in your browser. Nothing you type is sent anywhere.',
    whatIsTitle: 'What is X% of Y?',
    whatPercentTitle: 'X is what percent of Y?',
    changeTitle: 'Percentage increase or decrease',
    percentLabel: 'Percentage (X)',
    valueLabel: 'Value (Y)',
    partLabel: 'Part (X)',
    wholeLabel: 'Whole (Y)',
    startLabel: 'Starting value',
    endLabel: 'Ending value',
    buttonPercentOf: 'Calculate X% of Y',
    buttonWhatPercent: 'Calculate the percentage',
    buttonChange: 'Calculate the change',
    placeholder: 'Enter both values to see the result.',
  },
};

const zh: typeof en = {
  skip: '跳到正文',
  primaryNav: '主导航',
  nav: {
    calculator: '计算器',
    basics: '百分比基础',
    change: '百分比变化',
    about: '关于',
    contact: '联系',
  },
  languageLabel: 'English',
  languageSwitchAria: '切换语言',
  heroEyebrow: '免费 · 无需注册 · 无广告',
  heroCtaPrimary: '打开百分比计算器',
  heroCtaSecondary: '从基础开始',
  toolEyebrow: '计算器',
  faqHeading: '常见问题',
  lastReviewed: '最后复核',
  eyebrows: {
    guide: '指南',
    changelog: '更新日志',
    about: '关于',
    contact: '联系',
    privacy: '隐私',
    terms: '条款',
    tool: '计算器',
  },
  footer: {
    product: '产品',
    guides: '指南',
    company: '关于本站',
    legal: '法律信息',
    home: '首页',
    calculator: '百分比计算器',
    whatIs: '什么是百分比？',
    change: '百分比变化',
    about: '关于',
    contact: '联系',
    changelog: '更新日志',
    privacy: '隐私政策',
    terms: '使用条款',
    operatedBy: '运营主体',
    termsLead: '计算结果仅供参考 — 请阅读',
    termsLink: '使用条款',
    blurb: '免费的百分比计算器，提供三种计算模式和通俗易懂的中文指南。',
  },
  calculator: {
    heading: '使用计算器',
    hint: '三种计算都在你的浏览器中完成，输入的内容不会发送到任何地方。',
    whatIsTitle: 'X% 的 Y 是多少？',
    whatPercentTitle: 'X 占 Y 的百分之几？',
    changeTitle: '百分比增长或下降',
    percentLabel: '百分比（X）',
    valueLabel: '数值（Y）',
    partLabel: '部分（X）',
    wholeLabel: '整体（Y）',
    startLabel: '起始值',
    endLabel: '结束值',
    buttonPercentOf: '计算 X% 的 Y',
    buttonWhatPercent: '计算百分比',
    buttonChange: '计算变化',
    placeholder: '输入两个数值后查看结果。',
  },
};

export const UI: Record<UiLocale, typeof en> = { en, zh };

export function getUi(locale: string): typeof en {
  return UI[uiLocale(locale)];
}
