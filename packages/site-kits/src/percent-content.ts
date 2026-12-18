import { percentFaqZh, percentPageContentZh } from './percent-content-zh';

/**
 * Editorial content for the controlled percentage-calculator template.
 * All strings are original; numeric examples are verified by src/lib/percentage.test.ts
 * and the pages cite the two external references stored in the blueprint evidence list.
 * Placeholders like {{CONTACT_URL}} are replaced by the generator with escaped values.
 */
export interface PageContent {
  intro: string;
  body: string;
}

export const percentPageContent: Record<string, PageContent> = {
  '/': {
    intro:
      '<p class="lede">Percent Calc is a free percentage calculator for the three questions that come up most often: a percentage of a number, one number as a percentage of another, and the change between two values. Every result shows the formula that produced it, so you can check the arithmetic instead of trusting a black box.</p>',
    body: `
<section>
  <h2>Three percentage questions, one page</h2>
  <p>Most percentage problems are one of three questions. Our <a href="/percentage-calculator">percentage calculator</a> gives each question its own form so you never have to work out which box takes which number.</p>
  <ul class="card-list">
    <li><a href="/percentage-calculator#percent-of">What is X% of Y?</a><span>Turn a percent into an amount. For example, 15% of 200 is 30.</span></li>
    <li><a href="/percentage-calculator#what-percent">X is what percent of Y?</a><span>Express a part against a whole. For example, 30 out of 200 is 15%.</span></li>
    <li><a href="/percentage-calculator#percent-change">From one value to another</a><span>Measure an increase or decrease. From 200 to 250 is a 25% rise.</span></li>
  </ul>
</section>

<section>
  <h2>What makes this calculator different</h2>
  <p>The calculator is deliberately small. It runs entirely in your browser, loads no advertising or analytics scripts, and asks for no account. Each answer comes with the formula and a sentence that says what the number means, so a result you paste into a report can be explained later.</p>
  <p>The inputs accept decimals, negative numbers, and values with many digits. Rounding is shown to six significant decimals at most; the exact arithmetic is done in JavaScript numbers, which is accurate enough for everyday budgeting, coursework, and quick checks.</p>
</section>

<section>
  <h2>A worked example you can verify by hand</h2>
  <p>Suppose a pair of shoes costs 200 and the sale takes 15% off. To find the saving, multiply 200 by 15 and divide by 100. That gives 30, so the price you pay is 200 - 30 = 170. The same three numbers answer the reverse question: 30 is 15% of 200, and the change from 200 to 170 is a 15% decrease.</p>
  <table>
    <thead><tr><th>Question</th><th>Numbers</th><th>Answer</th></tr></thead>
    <tbody>
      <tr><td>What is 15% of 200?</td><td>15, 200</td><td>30</td></tr>
      <tr><td>30 is what percent of 200?</td><td>30, 200</td><td>15%</td></tr>
      <tr><td>Change from 200 to 170</td><td>200, 170</td><td>-15%</td></tr>
    </tbody>
  </table>
</section>

<section>
  <h2>Accuracy, limits, and what the answer means</h2>
  <p>A percentage is a ratio with a denominator of 100. That definition matters because it tells you which value is the base. "20% off" uses the original price as the base, while "sales rose 20%" could use either last month or this month depending on the wording. When a result looks surprising, write down the two values and confirm you chose the right base before acting on it.</p>
  <p>This site does not provide financial, medical, or legal advice. It performs arithmetic and explains it. For decisions with real consequences, use the calculator as a check and consult a qualified professional about the assumptions behind the numbers. Read the <a href="/terms">terms of use</a> for the full scope.</p>
</section>

<section>
  <h2>Start with the question you have</h2>
  <p>If you already know the numbers, open the <a href="/percentage-calculator">calculator</a>. If you are learning the topic, the guide <a href="/guides/what-is-a-percentage">What is a percentage?</a> explains the vocabulary, and <a href="/guides/percentage-change">Percentage change</a> walks through increases, decreases, and the difference between percent and percentage point.</p>
</section>`,
  },

  '/percentage-calculator': {
    intro:
      '<p class="lede">Pick the question that matches your problem, enter two numbers, and press Calculate. The answer and the formula update instantly, and nothing leaves your browser.</p>',
    body: `
<section>
  <h2>The three formulas, in plain language</h2>
  <h3>1. What is X% of Y?</h3>
  <p>Convert the percent to a decimal, then multiply. X% of Y is <strong>(X / 100) × Y</strong>. For example, 15% of 200 is 0.15 × 200 = 30. The percent is the part out of every hundred; the value is the whole amount you are taking a part from.</p>
  <h3>2. X is what percent of Y?</h3>
  <p>Divide the part by the whole and scale to 100. The formula is <strong>(X / Y) × 100</strong>. If 30 of 200 people chose tea, then 30 / 200 = 0.15 and the answer is 15%. The whole must not be zero because dividing by zero has no meaning.</p>
  <h3>3. Percentage increase or decrease</h3>
  <p>Subtract the old value from the new value, divide by the old value, then multiply by 100: <strong>((new − old) / old) × 100</strong>. A move from 200 to 250 gives (50 / 200) × 100 = 25%; a move from 200 to 150 gives −25%. A negative answer is a decrease.</p>
</section>

<section>
  <h2>Worked checks</h2>
  <table>
    <thead><tr><th>Mode</th><th>Input</th><th>Expected</th></tr></thead>
    <tbody>
      <tr><td>X% of Y</td><td>15, 200</td><td>30</td></tr>
      <tr><td>X is what percent of Y</td><td>30, 200</td><td>15</td></tr>
      <tr><td>Percent change</td><td>200 → 250</td><td>25</td></tr>
      <tr><td>Percent change</td><td>200 → 150</td><td>-25</td></tr>
      <tr><td>X is what percent of Y</td><td>1, 3</td><td>33.333333…</td></tr>
    </tbody>
  </table>
</section>

<section>
  <h2>Limits and edge cases</h2>
  <p>A zero whole makes the "what percent" question undefined, and a zero starting value makes percentage change undefined; the calculator returns a plain error message instead of a made-up number. Negative values are accepted and follow the same formulas. Percentage change uses the absolute value of the starting number as its base, which keeps a change from -100 to -50 reading as +50% rather than flipping the sign.</p>
  <p>The tool shows a rounded answer but keeps full precision internally between steps, so you can enter the displayed result into another calculation without losing accuracy. Results are rounded to at most six decimal places.</p>
</section>

<section>
  <h2>How to read a result without being misled</h2>
  <p>Percentages compare to a chosen base. A change from 50 to 75 is a 50% increase, while reversing it from 75 to 50 is a 33.33% decrease — the same two numbers, different bases. When two percentages are compared, check that both use the same denominator. A difference between "5%" and "7%" is two percentage points, but relative to 5% it is a 40% increase. The guide on <a href="/guides/percentage-change">percentage change</a> covers this distinction with more examples.</p>
  <p>Once you have an answer, sanity-check the direction: a discount should lower the price, and a tax should raise it. If the number looks too far from your estimate, re-read the labels in the form; "percentage" and "value" are easy to swap.</p>
</section>`,
  },

  '/guides/percentage-change': {
    intro:
      '<p class="lede">Percentage change tells you how far a value moved relative to where it started. The formula is short, but the choice of base and the difference from percentage points trip people up.</p>',
    body: `
<section>
  <h2>The formula</h2>
  <p>Percentage change = (new value − old value) ÷ old value × 100. The result is positive for an increase, negative for a decrease, and zero when the two values are equal. The old value is always the denominator because it is the starting point you are measuring from.</p>
  <p>Worked example: a library had 1,200 members and now has 1,500. The change is (1,500 − 1,200) ÷ 1,200 = 0.25, so membership grew 25%. Going the other way, from 1,500 down to 1,200 is (1,200 − 1,500) ÷ 1,500 = −0.2, a 20% decline. The two directions are not equal because the starting values differ.</p>
</section>

<section>
  <h2>Step by step with the calculator</h2>
  <ol>
    <li>Write down the old value and the new value, in that order.</li>
    <li>Open the <a href="/percentage-calculator#percent-change">percentage change calculator</a>.</li>
    <li>Enter the old value in the "Starting value" field and the new value in the "Ending value" field.</li>
    <li>Read the result and compare it with the estimate you made first.</li>
  </ol>
  <p>Doing the estimate first is a simple guard against swapping the fields. A rise from 80 to 100 must be positive and larger than 10%; a fall from 100 to 80 must be negative. If the sign is wrong, the inputs are the likely cause.</p>
</section>

<section>
  <h2>Percent vs percentage points</h2>
  <p>A percentage point is the arithmetic difference between two percentages. If a loan rate rises from 5% to 7%, that is an increase of 2 percentage points, but a 40% relative increase in the rate itself: (7 − 5) ÷ 5 = 0.4. News reports often mix the two phrases, so say which one you mean. Use percentage points for the gap between two rates and percentage change for how much one rate moved relative to its own starting value.</p>
</section>

<section>
  <h2>Common mistakes</h2>
  <ul>
    <li><strong>Using the new value as the base.</strong> Change is always measured against the old value unless a question explicitly says otherwise.</li>
    <li><strong>Chaining percentages by adding them.</strong> A 10% rise followed by a 10% fall does not return to the start: 100 becomes 110, then 99.</li>
    <li><strong>Starting from zero.</strong> A change from 0 to any value has no defined percentage because the base is zero. Report the absolute change instead.</li>
    <li><strong>Comparing without a common denominator.</strong> A 5% change in a small group and a 5% change in a large group are the same relative change but very different absolute amounts.</li>
  </ul>
</section>

<section>
  <h2>Where to use it</h2>
  <p>Percentage change is useful for price movements, traffic or sales comparisons, weight and fitness tracking, and checking whether a discount was applied correctly. It is not a measure of statistical significance or of cause and effect; a change in a percentage over time can have many explanations. Treat the calculation as a description of two numbers, not proof of why they differ.</p>
  <p>The definition and formula are consistent with the references listed on the <a href="/about">about page</a>. For the underlying vocabulary see <a href="/guides/what-is-a-percentage">What is a percentage?</a>.</p>
</section>`,
  },

  '/guides/what-is-a-percentage': {
    intro:
      '<p class="lede">A percentage is a way to write a part of a hundred. The word itself means "per hundred", which is why 15% and 15/100 and 0.15 all describe the same quantity.</p>',
    body: `
<section>
  <h2>Percent means per hundred</h2>
  <p>Fifteen percent, written 15%, means fifteen out of every hundred — the fraction 15/100 or the decimal 0.15. The percent sign is a compact way to say "divided by 100". That is the whole idea: any number followed by % is that number divided by 100.</p>
  <p>This is why 50% is one half, 25% is one quarter, and 100% is the whole thing. The definitions used here match the reference pages recorded in the site evidence list: <a href="https://www.mathsisfun.com/percentage.html" rel="noopener">Math is Fun — Introduction to Percents</a> and <a href="https://en.wikipedia.org/wiki/Percentage" rel="noopener">Wikipedia — Percentage</a>.</p>
</section>

<section>
  <h2>Converting between forms</h2>
  <table>
    <thead><tr><th>Percent</th><th>Decimal</th><th>Fraction</th></tr></thead>
    <tbody>
      <tr><td>10%</td><td>0.10</td><td>1/10</td></tr>
      <tr><td>25%</td><td>0.25</td><td>1/4</td></tr>
      <tr><td>50%</td><td>0.50</td><td>1/2</td></tr>
      <tr><td>75%</td><td>0.75</td><td>3/4</td></tr>
      <tr><td>150%</td><td>1.50</td><td>3/2</td></tr>
    </tbody>
  </table>
  <p>To turn a percent into a decimal, divide by 100 (move the decimal point two places left). To turn a decimal into a percent, multiply by 100. To turn a fraction into a percent, divide the top number by the bottom number and multiply by 100: 3 ÷ 8 = 0.375, so 3/8 is 37.5%.</p>
</section>

<section>
  <h2>The three everyday questions</h2>
  <p><strong>Finding a percentage of an amount.</strong> 20% of 90 is (20 ÷ 100) × 90 = 18. In a shop, this is the saving on a 90 item with 20% off.</p>
  <p><strong>Finding what percent one number is of another.</strong> If 18 of 90 students walk to school, then 18 ÷ 90 = 0.2, or 20%. The part always goes on top and the whole on the bottom.</p>
  <p><strong>Finding the change between two numbers.</strong> From 90 to 72 the change is (72 − 90) ÷ 90 = −0.2, a 20% decrease. The <a href="/percentage-calculator">percentage calculator</a> handles all three questions and shows the formula it used.</p>
</section>

<section>
  <h2>Percentages larger than 100 and below zero</h2>
  <p>A percentage does not have to sit between 0 and 100. 150% of 40 is 60; 200% is twice the amount. A negative percentage is used for a decrease — a change of −25% means the new value is 75% of the old one. The arithmetic stays the same; only the interpretation changes.</p>
  <p>Be careful with phrases like "200% cheaper". A discount cannot take a positive price below zero, so such a claim is usually a mistake or marketing exaggeration. When a number does not make sense, translate the sentence back into the fraction it describes.</p>
  <p>One useful self-check is to work backwards to the whole. If 15% of a value is 30, then 100% of that value is 30 ÷ 0.15 = 200. Asking “what would 100% be?” catches a misread base quickly: an answer that implies a whole smaller than the part it comes from is almost always wrong.</p>
</section>

<section>
  <h2>Percent, percent, and percentage points</h2>
  <p>Percent is the unit; percentage points describe the gap between two percentages. Moving from 10% to 12% is a rise of 2 percentage points and a 20% relative increase. Keeping these words separate makes news stories and reports much easier to check. The <a href="/guides/percentage-change">percentage change guide</a> covers this with worked numbers.</p>
</section>`,
  },

  '/about': {
    intro:
      '<p class="lede">Percent Calc is a small, independent tool site maintained as the first end-to-end demonstration of the Auto Site Factory pipeline.</p>',
    body: `
<section>
  <h2>Who runs this site</h2>
  <p>The site is operated by {{OPERATOR_NAME}}. It has no team page, no invented author biographies, and no claimed certifications. Contact is handled through a single public issue tracker, linked on the <a href="/contact">contact page</a>.</p>
</section>
<section>
  <h2>Why the site exists</h2>
  <p>The goal is narrow: give a correct answer to a percentage question, show the formula, and make the page usable with a keyboard or a screen reader. We do not use advertising, analytics, or affiliate links, and there is no account to create. You can read the full data inventory on the <a href="/privacy">privacy page</a>.</p>
</section>
<section>
  <h2>How the answers are checked</h2>
  <p>The calculator's arithmetic lives in a small, independent module with unit tests covering zero, negative numbers, rounding, and the three formulas. The same tested module runs in the page itself. Content is reviewed by hand, dates are shown with the pages, and corrections are recorded in the <a href="/changelog">changelog</a>. The site was last reviewed on <time datetime="{{REVIEWED_AT}}">{{REVIEWED_AT}}</time>.</p>
</section>
<section>
  <h2>Editorial policy</h2>
  <p>Definitions and formulas cite their sources at the point of use. We do not publish health, legal, or financial advice, and we do not claim rankings, traffic numbers, or user counts we cannot verify. If you spot an error, please report it with the page address and the numbers you entered so it can be reproduced.</p>
</section>`,
  },

  '/contact': {
    intro:
      '<p class="lede">There is no contact form on this site, so there is no inbox to collect. The public issue tracker is the fastest way to report a calculation problem or a wording mistake.</p>',
    body: `
<section>
  <h2>Report a problem</h2>
  <p>Open an issue at <a href="{{CONTACT_URL}}" rel="noopener">{{CONTACT_URL}}</a>. Please include the page address, the numbers you entered, the answer you expected, and the answer the page showed. Screenshots help, but remove anything personal before uploading.</p>
</section>
<section>
  <h2>What to expect</h2>
  <p>Reports are read in the order they arrive and corrections are logged in the <a href="/changelog">changelog</a>. We cannot give individual financial, medical, or legal advice, and we do not offer private support by email.</p>
</section>
<section>
  <h2>Privacy questions</h2>
  <p>The issue tracker is hosted by GitHub, so anything you post there is visible to others and is covered by GitHub's own privacy statement. Do not post personal details. For what this site itself processes, see the <a href="/privacy">privacy policy</a>.</p>
</section>`,
  },

  '/privacy': {
    intro:
      '<p class="lede">Percent Calc is built so that there is very little to disclose. This page describes exactly what is and is not processed when you use the site.</p>',
    body: `
<section>
  <h2>What we do not collect</h2>
  <p>There are no user accounts, no sign-up, no email newsletter, and no contact form. We set no cookies and load no analytics, advertising, or social-media scripts. No third-party fonts or images are requested. Calculator inputs stay in your browser and are not sent to us.</p>
</section>
<section>
  <h2>Hosting logs</h2>
  <p>The site is served through a hosting provider, Vercel, which may process standard server logs — such as IP address, browser user agent, and the requested URL — to deliver the site and protect it against abuse. This processing is governed by the provider's own privacy policy at <a href="https://vercel.com/legal/privacy-policy" rel="noopener">vercel.com/legal/privacy-policy</a>. We do not use those logs to build profiles.</p>
</section>
<section>
  <h2>Your choices and contact</h2>
  <p>Because the site does not store personal data, there is no stored profile to export or delete. If you have a privacy question, open a public issue at <a href="{{CONTACT_URL}}" rel="noopener">{{CONTACT_URL}}</a> and avoid including personal information. If you contact us through GitHub, GitHub processes that content under its own terms.</p>
</section>
<section>
  <h2>Changes</h2>
  <p>If the site starts using any new data source or third-party service, this page will be updated before the change goes live and the change will be recorded in the <a href="/changelog">changelog</a>. Last reviewed: <time datetime="{{REVIEWED_AT}}">{{REVIEWED_AT}}</time>.</p>
</section>`,
  },

  '/terms': {
    intro:
      '<p class="lede">These terms explain what you can expect from Percent Calc and what we ask of you. They are written to be read, not hidden.</p>',
    body: `
<section>
  <h2>Informational tool</h2>
  <p>Percent Calc performs arithmetic and explains the result. The pages are for general information and education. They are not financial, legal, medical, or tax advice. Before relying on a number for a decision with real consequences, check the inputs and, where appropriate, ask a qualified professional.</p>
</section>
<section>
  <h2>No warranty</h2>
  <p>The site is provided "as is" and "as available". We work to keep the formulas and examples correct and record corrections in the <a href="/changelog">changelog</a>, but we do not promise that the site will always be available or that every page is free of errors. To the fullest extent permitted by law, we are not liable for losses arising from use of the site.</p>
</section>
<section>
  <h2>Acceptable use</h2>
  <p>You may use the calculator for personal, educational, and commercial work. Do not use the site to break the law, to attack or overload the service, to scrape it in a way that degrades it for others, or to misrepresent its output as professional advice. Do not remove attribution or present the site as your own product.</p>
</section>
<section>
  <h2>Content and changes</h2>
  <p>Unless stated otherwise, the text and design on this site are provided for you to read and use. The definitions quote only short factual points from the sources named on the <a href="/about">about page</a>; no article text is reproduced. We may change, suspend, or discontinue parts of the site, and will date material changes in the <a href="/changelog">changelog</a>. Continued use after a change means you accept the updated terms.</p>
</section>`,
  },

  '/changelog': {
    intro:
      '<p class="lede">A dated record of changes to the Percent Calc calculator and its pages.</p>',
    body: `
<section>
  <h2>2026-12-18 — Initial release</h2>
  <ul>
    <li>Published the three-mode <a href="/percentage-calculator">percentage calculator</a> with unit tests for zero, negative, and rounding cases.</li>
    <li>Published <a href="/guides/what-is-a-percentage">What is a percentage?</a> and <a href="/guides/percentage-change">Percentage change</a>.</li>
    <li>Added about, contact, privacy, terms, sitemap, robots.txt, and llms.txt pages.</li>
    <li>Reviewed every page for a single H1, a self-referencing canonical URL, and keyboard access.</li>
  </ul>
</section>`,
  },
};

export const percentFaq: Array<{ question: string; answer: string }> = [
  {
    question: 'How do I calculate a percentage of a number?',
    answer:
      'Divide the percentage by 100 and multiply by the number. For 15% of 200: 15 ÷ 100 = 0.15, then 0.15 × 200 = 30. The first calculator on this page does that step for you.',
  },
  {
    question: 'What is the difference between percent and percentage points?',
    answer:
      'Percent describes a relative change from a base. Percentage points are the simple difference between two percentages. Moving from 10% to 12% is up 2 percentage points and a 20% relative increase.',
  },
  {
    question: 'Why does the calculator say the answer is undefined?',
    answer:
      'A percentage of zero has no defined value. If the whole is zero in “X is what percent of Y?”, or the starting value is zero in a percentage change, there is no meaningful base to divide by. Use a difference in absolute units instead.',
  },
  {
    question: 'Does this percentage calculator work offline or send data anywhere?',
    answer:
      'The calculation runs in your browser with JavaScript. Your inputs are not transmitted to us and the site does not use analytics or advertising scripts. The page loads no third-party resources.',
  },
];


/** Both locales bundled by the generator (English at root, Chinese under /zh). */
export const pageContentByLocale: Record<string, Record<string, PageContent>> = {
  en: percentPageContent,
  'zh-CN': percentPageContentZh,
};

export const faqByLocale: Record<string, Array<{ question: string; answer: string }>> = {
  en: percentFaq,
  'zh-CN': percentFaqZh,
};
