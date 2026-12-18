import { test, expect } from './support/test';

test.describe('Xbox OAuth Setup Guide', () => {
  test('renders guide steps with dynamic callback URLs and returns to Settings', async ({ page }) => {
    await page.goto('/settings/');
    await page.getByRole('link', { name: 'Setup Guide' }).first().click();
    await expect(page).toHaveURL(/\/xbox-guide\/?$/);
    await expect(page.getByRole('heading', { name: 'Xbox OAuth Setup Guide' })).toBeVisible();

    for (const step of [
      'Create a Free Azure Account',
      'Register a New Application',
      'Copy the Application (Client) ID',
      'Create a Client Secret',
      'Update the Manifest',
      'Enter the Credentials in cpak',
    ]) {
      await expect(page.getByRole('heading', { name: step })).toBeVisible();
    }
    const pageText = await page.locator('main').innerText();
    expect(pageText).toContain('requestedAccessTokenVersion');
    expect(pageText).toContain('AzureADandPersonalMicrosoftAccount');
    expect(pageText).toContain('http://localhost:3100/api/auth/xbox/callback');
    expect(pageText).toContain('https://127.0.0.1:3100/api/auth/xbox/callback');

    await page.getByRole('button', { name: 'Back to Settings' }).click();
    await expect(page).toHaveURL(/\/settings\/?$/);
  });

  test('yellow notes and long commands stay inside mobile viewports', async ({ page }) => {
    await page.goto('/xbox-guide/');
    await page.getByText('Redirect URI - important:').scrollIntoViewIfNeeded();

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(150);
      const metrics = await page.evaluate(() => {
        const viewport = document.documentElement.clientWidth;
        const notices = [...document.querySelectorAll('.notice')].map((el) => {
          const rect = el.getBoundingClientRect();
          return { left: rect.left, right: rect.right, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
        });
        return {
          viewport,
          scrollWidth: document.documentElement.scrollWidth,
          notices,
        };
      });

      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.viewport + 1);
      expect(metrics.notices.length).toBeGreaterThan(0);
      for (const notice of metrics.notices) {
        expect(notice.left).toBeGreaterThanOrEqual(0);
        expect(notice.right).toBeLessThanOrEqual(metrics.viewport + 1);
        expect(notice.scrollWidth).toBeLessThanOrEqual(notice.clientWidth + 1);
      }
    }
  });
});
