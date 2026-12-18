export interface SitePageMeta {
  slug: string;
  pageType: string;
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
    "title": "Percentage Calculator — Solve Percent Problems Fast",
    "description": "Use a free percentage calculator to find X% of Y, work out what percent one number is of another, and measure percentage change with the formula shown.",
    "h1": "Work out any percentage in seconds",
    "schemaTypes": [
      "WebSite"
    ],
    "indexable": true
  },
  {
    "slug": "/percentage-calculator/",
    "pageType": "tool",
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
    "slug": "/guides/percentage-change/",
    "pageType": "guide",
    "title": "Percentage Increase and Decrease, Explained",
    "description": "Learn the percentage change formula with worked examples, common mistakes to avoid, and a calculator that shows every step of the answer.",
    "h1": "How percentage change works",
    "schemaTypes": [
      "Article"
    ],
    "indexable": true
  },
  {
    "slug": "/guides/what-is-a-percentage/",
    "pageType": "guide",
    "title": "What Is a Percentage? A Plain-English Guide",
    "description": "Percent means per hundred. Learn how to turn percentages into decimals and fractions, with examples, a conversion table, and the definition in context.",
    "h1": "What does percent mean?",
    "schemaTypes": [
      "Article"
    ],
    "indexable": true
  },
  {
    "slug": "/about/",
    "pageType": "about",
    "title": "About Percent Calc — Who Runs This Tool",
    "description": "Learn who maintains Percent Calc, why this free percentage calculator exists, how its answers are tested, and how to report a mistake or suggest a change.",
    "h1": "About Percent Calc",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  },
  {
    "slug": "/contact/",
    "pageType": "contact",
    "title": "Contact Percent Calc — Report a Problem",
    "description": "Report a calculation error, suggest a guide, or raise a privacy question. Find the public issue tracker and the details we ask you to include.",
    "h1": "Contact us without a form",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  },
  {
    "slug": "/privacy/",
    "pageType": "privacy",
    "title": "Privacy Policy — Percent Calc",
    "description": "How Percent Calc handles information: no accounts, no cookies, no analytics, and no advertising scripts. Read what the hosting provider processes.",
    "h1": "Privacy policy",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  },
  {
    "slug": "/terms/",
    "pageType": "terms",
    "title": "Terms of Use — Percent Calc",
    "description": "The rules for using Percent Calc: informational results, no financial or legal advice, no warranty, acceptable use, and how changes to these terms work.",
    "h1": "Terms of use",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  },
  {
    "slug": "/changelog/",
    "pageType": "changelog",
    "title": "Changelog — Percent Calc",
    "description": "Follow the changes to Percent Calc: launch notes, calculator improvements, corrected examples, and accessibility updates with dates for each entry.",
    "h1": "Changelog",
    "schemaTypes": [
      "WebPage"
    ],
    "indexable": true
  }
];
