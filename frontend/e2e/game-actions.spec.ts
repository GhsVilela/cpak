import type { Page } from '@playwright/test';
import { test, expect } from './support/test';

const tileFor = (page: Page, title: string) =>
  page
    .locator('[data-testid="game-grid"] > div')
    .filter({ has: page.locator('h3', { hasText: title }) });

test.describe('game library interactions', () => {
  test('tile opens the game detail page with returnTo and back navigation restores the library', async ({
    page,
  }) => {
    await page.goto('/steam/?profileId=steam-1');
    await tileFor(page, 'Hollow Knight').locator('h3').click();

    await expect(page).toHaveURL(/\/steam\/game\/?\?id=1001&profileId=steam-1&returnTo=/);
    await expect(page).toHaveURL(/returnTo=%2Fsteam%2F%3FprofileId%3Dsteam-1/);
    await expect(page.getByRole('heading', { name: 'Hollow Knight', level: 1 })).toBeVisible();

    await page.getByRole('button', { name: 'Back to games' }).click();
    await expect(page).toHaveURL(/\/steam\/\?profileId=steam-1$/);
    await expect(page.getByRole('heading', { name: 'Steam Library' })).toBeVisible();
  });

  test('desktop edit modal edits and resets a custom title', async ({ page, mockApi }) => {
    await page.goto('/steam/?profileId=steam-1');
    const tile = tileFor(page, 'Hollow Knight');
    await tile.hover();
    await tile.getByRole('button', { name: 'Edit game' }).click();

    const modal = page
      .getByText('Edit Game')
      .locator('xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " panel ")][1]');
    await expect(modal).toBeVisible();
    const titleInput = modal.locator('input[type="text"]');
    await titleInput.fill('Hollow Knight: Custom');
    await modal.getByRole('button', { name: 'Reset' }).click();
    await expect(titleInput).toHaveValue('Hollow Knight');

    await titleInput.fill('Hollow Knight: Custom');
    await modal.getByRole('button', { name: 'Save Changes' }).click();

    await expect.poll(() => mockApi.lastRequest('PATCH', '/api/games/s1')?.body).toEqual({
      customTitle: 'Hollow Knight: Custom',
    });
    await expect(tileFor(page, 'Hollow Knight: Custom')).toBeVisible();
    await expect(page.getByText('Edit Game')).toHaveCount(0);

    await page.reload();
    await expect(tileFor(page, 'Hollow Knight: Custom')).toBeVisible();
  });

  test('desktop edit modal validates, uploads, deletes and undoes images', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/steam/?profileId=steam-1');
    const tile = tileFor(page, 'Hollow Knight');
    await tile.hover();
    await tile.getByRole('button', { name: 'Edit game' }).click();

    const iconSection = page.locator('label', { hasText: 'Icon (64×64)' }).locator('..');
    const heroSection = page.locator('label', { hasText: 'Hero Banner (1920×620)' }).locator('..');

    await iconSection.locator('input[type="file"]').setInputFiles({
      name: 'too-big.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
    });
    await expect(page.getByText('File exceeds 10MB limit')).toBeVisible();
    await expect(iconSection.getByAltText('Icon preview')).toHaveCount(0);

    await iconSection.locator('input[type="file"]').setInputFiles({
      name: 'new-icon.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"/>'),
    });
    await expect(iconSection.getByAltText('Icon preview')).toBeVisible();

    await heroSection.getByRole('button', { name: 'Delete' }).click();
    await expect(heroSection.getByText('Deleted')).toBeVisible();
    await heroSection.getByRole('button', { name: 'Undo' }).click();
    await expect(heroSection.getByText('Deleted')).toHaveCount(0);

    await heroSection.getByRole('button', { name: 'Delete' }).click();
    await expect(heroSection.getByText('Deleted')).toBeVisible();

    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(page.getByText('Edit Game')).toHaveCount(0);
    await expect
      .poll(() => mockApi.requestsFor('PATCH', '/api/games/s1/images/icon').length)
      .toBe(1);
    await expect
      .poll(() => mockApi.requestsFor('DELETE', '/api/games/s1/images/hero').length)
      .toBe(1);

    const savedGame = mockApi.state.games.find((game) => game._id === 's1');
    expect(savedGame?.iconImagePath).toContain('uploads/s1-icon.svg');
    expect(savedGame?.heroImagePath).toBeUndefined();
  });

  test('desktop quick-hide action toggles the hidden flag and reloads the grid', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/steam/?profileId=steam-1');
    const tile = tileFor(page, 'Hades');
    await tile.hover();
    await tile.getByRole('button', { name: 'Hide game' }).click();

    await expect.poll(() => mockApi.requestsFor('PATCH', '/api/games/s4/hidden').length).toBe(1);
    await expect(tileFor(page, 'Hades')).toHaveCount(0);
    expect(mockApi.state.games.find((game) => game._id === 's4')?.isHidden).toBe(true);
  });
});

test.describe('mobile game actions sheet', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('opens with edit focused, supports Escape/backdrop/Cancel and hides a game', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/steam/?profileId=steam-1');
    const trigger = tileFor(page, 'Hades').getByRole('button', { name: 'Game options for Hades' });
    await trigger.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Edit game' })).toBeFocused();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');

    await trigger.click();
    await page.getByRole('button', { name: 'Close game actions' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await trigger.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await tileFor(page, 'Outer Wilds')
      .getByRole('button', { name: 'Game options for Outer Wilds' })
      .click();
    await page.getByRole('dialog').getByRole('button', { name: 'Hide game' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect
      .poll(() => mockApi.requestsFor('PATCH', '/api/games/s8/hidden').length)
      .toBe(1);
    await expect(tileFor(page, 'Outer Wilds')).toHaveCount(0);
  });
});
