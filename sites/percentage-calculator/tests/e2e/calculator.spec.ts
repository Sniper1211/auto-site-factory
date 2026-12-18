import { expect, test } from '@playwright/test';

test.describe('Percent Calc core journeys', () => {
  test('home page renders a heading and reaches the calculator', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toBeVisible();
    await page.getByRole('link', { name: 'Open the percentage calculator' }).click();
    await expect(page).toHaveURL(/\/percentage-calculator$/);
    await expect(page.locator('h1')).toHaveText('Solve a percentage problem');
  });

  test('X% of Y: 15% of 200 is 30', async ({ page }) => {
    await page.goto('/percentage-calculator');
    const form = page.locator('form[data-calc="percent-of"]');
    await form.locator('input[name="percent"]').fill('15');
    await form.locator('input[name="value"]').fill('200');
    await form.getByRole('button').click();
    await expect(form.locator('[data-result]')).toContainText('30');
    await expect(form.locator('[data-error]')).toBeHidden();
  });

  test('X is what percent of Y: 30 of 200 is 15%', async ({ page }) => {
    await page.goto('/percentage-calculator');
    const form = page.locator('form[data-calc="what-percent"]');
    await form.locator('input[name="part"]').fill('30');
    await form.locator('input[name="whole"]').fill('200');
    await form.getByRole('button').click();
    await expect(form.locator('[data-result]')).toContainText('15%');
  });

  test('percentage change: 200 to 250 is a 25% increase', async ({ page }) => {
    await page.goto('/percentage-calculator');
    const form = page.locator('form[data-calc="percent-change"]');
    await form.locator('input[name="from"]').fill('200');
    await form.locator('input[name="to"]').fill('250');
    await form.getByRole('button').click();
    await expect(form.locator('[data-result]')).toContainText('25% increase');
  });

  test('zero whole and zero starting value show an error, not a fake answer', async ({ page }) => {
    await page.goto('/percentage-calculator');
    const what = page.locator('form[data-calc="what-percent"]');
    await what.locator('input[name="part"]').fill('5');
    await what.locator('input[name="whole"]').fill('0');
    await what.getByRole('button').click();
    await expect(what.locator('[data-error]')).toContainText('cannot be zero');

    const change = page.locator('form[data-calc="percent-change"]');
    await change.locator('input[name="from"]').fill('0');
    await change.locator('input[name="to"]').fill('10');
    await change.getByRole('button').click();
    await expect(change.locator('[data-error]')).toContainText('cannot be zero');
  });

  test('empty inputs show a validation message', async ({ page }) => {
    await page.goto('/percentage-calculator');
    const form = page.locator('form[data-calc="percent-of"]');
    await form.locator('input[name="percent"]').fill('15');
    await form.getByRole('button').click();
    await expect(form.locator('[data-error]')).toContainText('Enter a number in both fields');
  });

  test('unknown URLs return a real 404 with noindex', async ({ request }) => {
    const response = await request.get('/this-page-does-not-exist');
    expect(response.status()).toBe(404);
    const html = await response.text();
    expect(html).toContain('noindex');
    expect(html).toContain('Page not found · 页面未找到');
  });

  test('footer reaches About, Contact, Privacy and Terms', async ({ page }) => {
    await page.goto('/');
    for (const path of ['/about', '/contact', '/privacy', '/terms']) {
      await expect(page.locator(`footer a[href="${path}"]`).first()).toBeVisible();
    }
    await page.locator('footer a[href="/privacy"]').click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.locator('h1')).toHaveText('Privacy policy');
  });

  test('SEO essentials are server-rendered', async ({ page }) => {
    await page.goto('/percentage-calculator');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/percentage-calculator$/);
    await expect(page.locator('h1')).toHaveCount(1);
    const description = await page.locator('meta[name="description"]').getAttribute('content');
    expect(description?.length).toBeGreaterThanOrEqual(120);
    expect(description?.length).toBeLessThanOrEqual(160);
    const robots = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robots).toContain('index');
    const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(jsonLd.join(' ')).toContain('FAQPage');
  });

  test('language switch goes to the Chinese counterpart with hreflang', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.locator('a.lang-switch[hreflang="zh-CN"]').click();
    await expect(page).toHaveURL(/\/zh$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await expect(page.locator('h1')).toHaveText('几秒钟算出任何百分比');
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute('href', /\/$/);
    await expect(page.locator('link[rel="alternate"][hreflang="zh-CN"]')).toHaveAttribute('href', /\/zh$/);
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveCount(1);
  });

  test('Chinese calculator: 15% of 200 gives Chinese result', async ({ page }) => {
    await page.goto('/zh/percentage-calculator');
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await expect(page.locator('h1')).toHaveText('解决你的百分比计算问题');
    const form = page.locator('form[data-calc="percent-of"]');
    await form.locator('input[name="percent"]').fill('15');
    await form.locator('input[name="value"]').fill('200');
    await form.getByRole('button').click();
    await expect(form.locator('[data-result]')).toContainText('200 的 15% = 30');
    const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(jsonLd.join(' ')).toContain('FAQPage');
    expect(jsonLd.join(' ')).toContain('"inLanguage":"zh-CN"');
  });

  test('Chinese guide has self canonical, English alternate and a working switch', async ({ page }) => {
    await page.goto('/zh/guides/what-is-a-percentage');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/zh\/guides\/what-is-a-percentage$/);
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute('href', /\/guides\/what-is-a-percentage$/);
    await page.locator('a.lang-switch[hreflang="en"]').click();
    await expect(page).toHaveURL(/\/guides\/what-is-a-percentage$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});
