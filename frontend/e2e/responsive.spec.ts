import { test, expect } from './support/test';

interface TileBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

async function tileBoxes(page: import('@playwright/test').Page): Promise<TileBox[]> {
  return page
    .getByTestId('game-grid')
    .locator(':scope > div')
    .evaluateAll((elements) =>
      elements.map((el) => {
        const rect = el.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      }),
    );
}

test.describe('mobile-first responsive layout', () => {
  test('phone grid uses 3 portrait columns; desktop grid uses 6 portrait columns', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/steam/?profileId=steam-1');
    await expect(page.locator('[data-testid="game-grid"] > div')).toHaveCount(7);
    const mobileTiles = await tileBoxes(page);
    expect(mobileTiles).toHaveLength(7);
    for (const tile of mobileTiles) {
      expect(Math.abs(tile.height - tile.width * 1.5)).toBeLessThan(2);
    }
    expect(mobileTiles[0].y).toBeCloseTo(mobileTiles[1].y, 0);
    expect(mobileTiles[1].y).toBeCloseTo(mobileTiles[2].y, 0);
    expect(mobileTiles[3].y).toBeGreaterThan(mobileTiles[0].y + mobileTiles[0].height - 5);
    expect(mobileTiles[0].x).toBeCloseTo(mobileTiles[3].x, 0);
    expect(mobileTiles[1].x).toBeGreaterThan(mobileTiles[0].x + mobileTiles[0].width - 5);

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.reload();
    await expect(page.locator('[data-testid="game-grid"] > div')).toHaveCount(7);
    const desktopTiles = await tileBoxes(page);
    expect(desktopTiles).toHaveLength(7);
    for (const tile of desktopTiles) {
      expect(Math.abs(tile.height - tile.width * 1.5)).toBeLessThan(2);
    }
    for (let i = 1; i < 6; i += 1) {
      expect(desktopTiles[i].y).toBeCloseTo(desktopTiles[0].y, 0);
    }
    expect(desktopTiles[6].y).toBeGreaterThan(desktopTiles[0].y + desktopTiles[0].height - 5);
  });

  test('mobile filter sheet opens, locks scrolling, applies a filter, and closes via done/backdrop', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/steam/?profileId=steam-1');
    await expect(page.locator('[data-testid="game-grid"] h3')).toHaveCount(7);

    const toggleFilters = page.getByRole('button', { name: 'Toggle filters' });
    await toggleFilters.click();
    await expect(toggleFilters).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText('Filters & sorting')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Close filters' })).toBeVisible();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

    const sheet = page.getByText('Filters & sorting').locator('xpath=ancestor::div[contains(@class,"fixed")][1]');
    const sheetBox = await sheet.boundingBox();
    expect(sheetBox).not.toBeNull();
    expect(sheetBox!.y + sheetBox!.height).toBeGreaterThanOrEqual(838);

    await sheet.getByRole('switch', { name: '100% Only' }).click();
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByText('Filters & sorting')).toBeHidden();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');

    await expect(page.locator('[data-testid="game-grid"] h3')).toHaveText(['Terraria']);
    await expect(toggleFilters.getByText('1')).toBeVisible();

    await toggleFilters.click();
    await expect(page.getByText('Filters & sorting')).toBeVisible();
    await page.getByRole('button', { name: 'Close filters' }).click({ position: { x: 10, y: 10 } });
    await expect(page.getByText('Filters & sorting')).toBeHidden();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  });

  test('key pages do not overflow horizontally at 320px', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 700 });
    const routes = [
      '/steam/?profileId=steam-1',
      '/xbox/?profileId=xbox-1',
      '/playstation/?profileId=ps-1',
      '/settings/',
      '/setup/?platform=steam',
      '/setup/?platform=xbox',
      '/setup/?platform=playstation',
      '/xbox-guide/',
      '/settings/edit?id=steam-1',
      '/settings/edit?id=ps-1',
      '/steam/game?id=1001&profileId=steam-1',
      '/playstation/game?id=3001&profileId=ps-1',
    ];

    for (const route of routes) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(overflow.scrollWidth, `horizontal overflow on ${route}`).toBeLessThanOrEqual(
        overflow.clientWidth + 1,
      );
    }
  });

  test('unsupported smaller heights still keep the mobile bottom navigation reachable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/settings/');
    const mobileNav = page.getByRole('navigation', { name: 'Primary mobile' });
    await expect(mobileNav).toBeVisible();
    const navBox = await mobileNav.boundingBox();
    expect(navBox).not.toBeNull();
    expect(navBox!.y + navBox!.height).toBeGreaterThanOrEqual(639);
    await expect(mobileNav.getByRole('link', { name: 'Settings' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
