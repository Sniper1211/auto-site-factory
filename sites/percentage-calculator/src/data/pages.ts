export interface SitePageMeta {
  slug: string;
  pageType: string;
  locale: string;
  title: string;
  description: string;
  h1: string;
  schemaTypes: string[];
  indexable: boolean;
}

export const pages: SitePageMeta[] = [
  {
    "slug": "/",
    "pageType": "home",
    "locale": "en",
    "title": "Percentage Calculator — Solve Percent Problems Fast",
    "description": "Use a free percentage calculator to find X% of Y, work out what percent one number is of another, and measure percentage change with the formula shown.",
    "h1": "Work out any percentage in seconds",
    "schemaTypes": [
      "WebSite"
    ],
    "indexable": true
  },
  {
    "slug": "/percentage-calculator",
    "pageType": "tool",
    "locale": "en",
    "title": "Percentage Calculator: Three Ways to Solve Percent",
    "description": "Calculate a percentage of a number, find what percent one value is of another, or get percentage increase and decrease. See the formula and steps.",
    "h1": "Solve a percentage problem",
    "schemaTypes": [
      "WebApplication",
      "FAQPage"
    ],
    "indexable": true
  },
  {
    "slug": "/guides/percentage-change",
    "pageType": "guide",
    "locale": "en",
    "title": "Percentage Increase and Decrease, Explained",
    "description": "Learn the percentage change formula with worked examples, common mistakes to avoid, and a calculator that shows every step of the answer.",
    "h1": "How percentage change works",
    "schemaTypes": [
      "Article"
    ],
    "indexable": true
  },
  {
    "slug": "/guides/what-is-a-percentage",
    "pageType": "guide",
    "locale": "en",
    "title": "What Is a Percentage? A Plain-English Guide",
    "description": "Percent means per hundred. Learn how to turn percentages into decimals and fractions, with examples, a conversion table, and the definition in context.",
    "h1": "What does percent mean?",
    "schemaTypes": [
      "Article"
    ],
    "indexable": true
  },
  {
    "slug": "/about",
    "pageType": "about",
    "locale": "en",
    "title": "About Percent Calc — Who Runs This Tool",
    "description": "Learn who maintains Percent Calc, why this free percentage calculator exists, how its answers are tested, and how to report a mistake or suggest a change.",
    "h1": "About Percent Calc",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  },
  {
    "slug": "/contact",
    "pageType": "contact",
    "locale": "en",
    "title": "Contact Percent Calc — Report a Problem",
    "description": "Report a calculation error, suggest a guide, or raise a privacy question. Find the public issue tracker and the details we ask you to include.",
    "h1": "Contact us without a form",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  },
  {
    "slug": "/privacy",
    "pageType": "privacy",
    "locale": "en",
    "title": "Privacy Policy — Percent Calc",
    "description": "How Percent Calc handles information: no accounts, no cookies, no analytics, and no advertising scripts. Read what the hosting provider processes.",
    "h1": "Privacy policy",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  },
  {
    "slug": "/terms",
    "pageType": "terms",
    "locale": "en",
    "title": "Terms of Use — Percent Calc",
    "description": "The rules for using Percent Calc: informational results, no financial or legal advice, no warranty, acceptable use, and how changes to these terms work.",
    "h1": "Terms of use",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  },
  {
    "slug": "/changelog",
    "pageType": "changelog",
    "locale": "en",
    "title": "Changelog — Percent Calc",
    "description": "Follow the changes to Percent Calc: launch notes, calculator improvements, corrected examples, and accessibility updates with dates for each entry.",
    "h1": "Changelog",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  },
  {
    "slug": "/zh",
    "pageType": "home",
    "locale": "zh-CN",
    "title": "百分比计算器 — 快速解决百分比问题",
    "description": "使用免费的百分比计算器，求一个数的百分之几、一个数占另一个数的百分比，以及两个数值之间的百分比增减。每一步显示所用公式，结果可自行验算，无需注册，没有广告。",
    "h1": "几秒钟算出任何百分比",
    "schemaTypes": [
      "WebSite"
    ],
    "indexable": true
  },
  {
    "slug": "/zh/percentage-calculator",
    "pageType": "tool",
    "locale": "zh-CN",
    "title": "百分比计算器：三种百分比问题一次解决",
    "description": "三种常见百分比计算同页完成：求一个数的百分之几、已知部分求占比，以及两个数值之间的增减。输入数字即得答案，同时给出公式和验算例子，整体为零等边界情况会明确提示。",
    "h1": "解决你的百分比计算问题",
    "schemaTypes": [
      "WebApplication",
      "FAQPage"
    ],
    "indexable": true
  },
  {
    "slug": "/zh/guides/percentage-change",
    "pageType": "guide",
    "locale": "zh-CN",
    "title": "百分比增减怎么算？公式、例题与常见错误",
    "description": "用公式和例题讲清百分比增减：先求新旧数值之差，再除以原值乘以 100。文章解释增减为何不对称、百分比和百分点的区别，以及起点为零时的处理方式，并附计算器链接。",
    "h1": "百分比变化是怎么计算的",
    "schemaTypes": [
      "Article"
    ],
    "indexable": true
  },
  {
    "slug": "/zh/guides/what-is-a-percentage",
    "pageType": "guide",
    "locale": "zh-CN",
    "title": "什么是百分比？一份通俗易懂的入门指南",
    "description": "百分比表示把一个整体平均分成一百份后取其中几份。本文用通俗中文解释百分号的含义、百分比与小数分数的转换，并给出换算表和三个生活例题，帮助你举一反三。",
    "h1": "百分比到底是什么意思？",
    "schemaTypes": [
      "Article"
    ],
    "indexable": true
  },
  {
    "slug": "/zh/about",
    "pageType": "about",
    "locale": "zh-CN",
    "title": "关于 Percent Calc — 这个工具由谁维护",
    "description": "了解 Percent Calc 由谁维护、为什么建立这个免费百分比计算器、如何用单元测试检查答案，以及发现错误时怎样通过公开问题页面提交报告。本站的编辑原则和复核日期也列在本页。",
    "h1": "关于 Percent Calc",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  },
  {
    "slug": "/zh/contact",
    "pageType": "contact",
    "locale": "zh-CN",
    "title": "联系 Percent Calc — 报告计算问题",
    "description": "反馈计算错误、提出指南选题或咨询隐私问题。本页给出公开问题页面入口，并说明报告计算错误时需要附上的页面地址、输入数字和预期结果。本站不设联系表单，也不收集个人信息。",
    "h1": "不用表单也能联系我们",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  },
  {
    "slug": "/zh/privacy",
    "pageType": "privacy",
    "locale": "zh-CN",
    "title": "隐私政策 — Percent Calc",
    "description": "Percent Calc 如何处理信息：没有账号，不设置 Cookie，不使用统计或广告脚本。本页说明 Vercel 托管的标准访问日志、哪些数据我们完全不收集，以及如何联系我们。",
    "h1": "隐私政策",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  },
  {
    "slug": "/zh/terms",
    "pageType": "terms",
    "locale": "zh-CN",
    "title": "使用条款 — Percent Calc",
    "description": "使用 Percent Calc 的规则：结果仅供参考，不构成财务、法律或医疗建议，本站不作任何形式的保证。条款说明可接受的使用方式、免责声明以及条款变更的通知方式，请仔细阅读。",
    "h1": "使用条款",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  },
  {
    "slug": "/zh/changelog",
    "pageType": "changelog",
    "locale": "zh-CN",
    "title": "更新日志 — Percent Calc",
    "description": "查看 Percent Calc 的变化记录：首次发布时间、计算器改进、例题更正与无障碍更新。每条更新都标注日期，并链接到对应的百分比计算器和指南，方便了解最近的改动。",
    "h1": "更新日志",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  }
];
