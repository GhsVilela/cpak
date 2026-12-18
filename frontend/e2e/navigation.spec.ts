import { test, expect } from './support/test';
import type { ProfileFixture } from './support/data';

const profile = (platform: ProfileFixture['platform'], id: string): ProfileFixture => ({
  _id: `${platform}-redirect`,
  platform,
  profileId: `${platform}-account-1`,
  displayName: 'Nova',
  isDefault: true,
  createdAt: '2026-01-01T00:00:00.000Z',
});

test.describe('routing and application shell', () => {
  test('redirects to Settings when there are no profiles', async ({ page, mockApi }) => {
    mockApi.state.profiles = [];
    await page.goto('/');
    await expect(page).toHaveURL(/\/settings\/?(?:\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  });

  test('redirects to Settings when loading profiles fails', async ({ page, mockApi }) => {
    mockApi.failNext('GET', '/api/profiles', 500);
    await page.goto('/');
    await expect(page).toHaveURL(/\/settings\/?(?:\?.*)?$/);
  });

  test('prefers Steam when profiles exist on multiple platforms', async ({ page, mockApi }) => {
    mockApi.state.profiles = [
      profile('playstation', 'ps'),
      profile('xbox', 'xbox'),
      profile('steam', 'steam'),
    ];
    await page.goto('/');
    await expect(page).toHaveURL(/\/steam\/?(\?.*)?$/);
  });

  test('falls back from Steam to Xbox and then PlayStation', async ({ page, mockApi }) => {
    mockApi.state.profiles = [profile('playstation', 'ps'), profile('xbox', 'xbox')];
    await page.goto('/');
    await expect(page).toHaveURL(/\/xbox\/?(\?.*)?$/);

    mockApi.state.profiles = [profile('playstation', 'ps')];
    await page.goto('/');
    await expect(page).toHaveURL(/\/playstation\/?(\?.*)?$/);
  });

  test('desktop sidebar navigates between libraries and Settings', async ({ page }) => {
    await page.goto('/steam/?profileId=steam-1');
    const sidebar = page.locator('aside');
    await expect(sidebar).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Primary mobile' })).toBeHidden();

    await expect(sidebar.getByRole('link', { name: 'Steam' })).toHaveAttribute('aria-current', 'page');

    await sidebar.getByRole('link', { name: 'Xbox' }).click();
    await expect(page).toHaveURL(/\/xbox\/?(?:\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'Xbox Achievements' })).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'Xbox' })).toHaveAttribute('aria-current', 'page');

    await sidebar.getByRole('link', { name: 'PlayStation' }).click();
    await expect(page).toHaveURL(/\/playstation\/?(?:\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'PlayStation Trophies' })).toBeVisible();

    await sidebar.getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings\/?(?:\?.*)?$/);
    await expect(sidebar.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
  });

  test('mobile bottom navigation and top bar show the active context', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/steam/?profileId=steam-1');

    const header = page.locator('header').first();
    const mobileNav = page.getByRole('navigation', { name: 'Primary mobile' });
    await expect(page.locator('aside')).toBeHidden();
    await expect(mobileNav).toBeVisible();
    await expect(header).toContainText('steam library');
    await expect(mobileNav.getByRole('link', { name: 'Steam' })).toHaveAttribute('aria-current', 'page');

    const headerRowBox = await header.locator(':scope > div').boundingBox();
    const logoLink = header.getByRole('link', { name: /Cross Platform Achievement Keeper home/i });
    const logoBox = await logoLink.locator('img').boundingBox();
    const wordmarkBox = await logoLink.getByText('cpak', { exact: true }).boundingBox();
    expect(headerRowBox).not.toBeNull();
    expect(logoBox).not.toBeNull();
    expect(wordmarkBox).not.toBeNull();
    const logoNameGap = wordmarkBox!.x - (logoBox!.x + logoBox!.width);
    const topGap = logoBox!.y - headerRowBox!.y;
    const bottomGap = headerRowBox!.y + headerRowBox!.height - (logoBox!.y + logoBox!.height);
    expect(Math.abs(topGap - logoNameGap)).toBeLessThan(1.5);
    expect(Math.abs(bottomGap - logoNameGap)).toBeLessThan(1.5);

    await mobileNav.getByRole('link', { name: 'PlayStation' }).click();
    await expect(page).toHaveURL(/\/playstation\/?(?:\?.*)?$/);
    await expect(header).toContainText('playstation library');
    await expect(mobileNav.getByRole('link', { name: 'PlayStation' })).toHaveAttribute('aria-current', 'page');

    await mobileNav.getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings\/?(?:\?.*)?$/);
    await expect(header).toContainText('Settings');
    await expect(mobileNav.getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');

    await page.goto('/setup/');
    await expect(header).toContainText('Add account');
    await page.goto('/xbox-guide/');
    await expect(header).toContainText('Xbox setup');
    await page.goto('/settings/edit/steam-1');
    await expect(header).toContainText('Edit profile');
  });

  test('branding shows the emblem icon beside the wordmark and full application name', async ({ page }) => {
    await page.goto('/steam/?profileId=steam-1');
    const sidebar = page.locator('aside');
    const logoLink = sidebar.getByRole('link', { name: /Cross Platform Achievement Keeper home/i });
    await expect(logoLink).toBeVisible();
    await expect(logoLink.locator('img')).toHaveCount(1);
    await expect(logoLink.locator('img')).toHaveAttribute('src', '/favicon.svg');
    await expect(logoLink.getByText('cpak', { exact: true })).toBeVisible();
    const tagline = logoLink.getByText('Cross Platform Achievement Keeper', { exact: true });
    await expect(tagline).toBeVisible();
    const box = await tagline.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeLessThan(16);
  });
});
