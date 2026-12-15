import { test, expect } from './support/test';
import type { Platform } from './support/data';

test.describe('library pages', () => {
  test('Steam library shows profile ID, stats, visible games and default profile controls', async ({
    page,
  }) => {
    await page.goto('/steam/?profileId=steam-1');

    await expect(page.getByRole('heading', { name: 'Steam Library' })).toBeVisible();
    await expect(page.locator('p.eyebrow').first()).toHaveText('76561198000000001');
    await expect(page.getByText('Hollow Knight')).toBeVisible();
    await expect(page.getByText('Terraria')).toBeVisible();
    await expect(page.getByText('Portal 2')).toHaveCount(0);

    await expect(
      page.locator('[title="Total achievements unlocked and tracked by cpak."]'),
    ).toContainText('31');
    await expect(page.getByText('Last Sync', { exact: true })).toBeVisible();

    const profileSelect = page.locator('#profile-select');
    await expect(profileSelect).toHaveValue('steam-1');
    await expect(profileSelect.locator('option')).toHaveText(['Nova', 'Alt Nova']);
    await expect(page.getByLabel('Default profile')).toBeVisible();
  });

  test('auto-selects the default profile when no profile is in the URL', async ({ page }) => {
    await page.goto('/steam/');
    await expect(page).toHaveURL(/profileId=steam-1/);
    await expect(page.locator('p.eyebrow').first()).toHaveText('76561198000000001');
    await expect(page.getByText('Terraria')).toBeVisible();
  });

  test('switching profiles reloads games and updates the profile ID and default profile', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/steam/?profileId=steam-1');
    await expect(page.getByText('Hollow Knight')).toBeVisible();

    await page.locator('#profile-select').selectOption('steam-2');
    await expect(page).toHaveURL(/profileId=steam-2/);
    await expect(page.locator('p.eyebrow').first()).toHaveText('76561198000000002');
    await expect(page.getByText('Half-Life 3')).toBeVisible();
    expect(mockApi.lastRequest('GET', '/api/games')?.query.profileId).toBe('steam-2');

    const setDefault = page.getByRole('button', { name: 'Set as default profile' });
    await setDefault.click();
    await expect(page.getByLabel('Default profile')).toBeVisible();
    await expect.poll(() => mockApi.requestsFor('PATCH', '/api/profiles/steam-2/default').length).toBe(1);
  });

  test('shows a sync progress banner, locks Edit/Sync, and cancels the sync', async ({
    page,
    mockApi,
  }) => {
    mockApi.state.syncStatus['steam-1'] = {
      current: {
        operationId: 'op-sync-1',
        status: 'running',
        phase: 'achievements',
        progress: 42,
        message: 'Fetching achievements...',
      },
      lastCompleted: { completedAt: '2026-12-15T10:00:00.000Z', status: 'success' },
    };

    await page.goto('/steam/?profileId=steam-1');
    await expect(page.getByText('Fetching achievements...')).toBeVisible();
    await expect(page.getByText('42%')).toBeVisible();
    await expect(page.locator('main a', { hasText: 'Edit' })).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('button', { name: 'Sync Now' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByText('Sync cancelled')).toBeVisible();
    await expect(page.getByText('Fetching achievements...')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Sync Now' })).toBeVisible();
    expect(mockApi.requestsFor('DELETE', '/api/sync/cancel/op-sync-1')).toHaveLength(1);
  });

  test('Sync Now reports progress, completes, shows a toast and refreshes games', async ({
    page,
    mockApi,
  }) => {
    const running = (progress: number, message: string) => ({
      current: {
        operationId: 'op-sync-2',
        status: 'running',
        phase: 'achievements',
        progress,
        message,
      },
    });
    mockApi.queueSyncOnTrigger('steam-1', [
      running(25, 'Fetching games...'),
      running(25, 'Fetching games...'),
      running(70, 'Downloading achievement icons...'),
      {
        current: null,
        lastCompleted: { completedAt: '2026-12-15T12:00:08.000Z', status: 'success' },
      },
    ]);

    await page.goto('/steam/?profileId=steam-1');
    await expect(page.getByText('Hollow Knight')).toBeVisible();
    const gameRequestsBefore = mockApi.requestsFor('GET', '/api/games').length;

    await page.getByRole('button', { name: 'Sync Now' }).click();
    await expect(page.getByText('Sync started')).toBeVisible();
    await expect(page.getByText('Fetching games...')).toBeVisible();
    await expect(page.getByText('Sync completed successfully!')).toBeVisible({ timeout: 12_000 });
    await expect(page.getByText('Fetching games...')).toHaveCount(0);
    await expect
      .poll(() => mockApi.requestsFor('GET', '/api/games').length)
      .toBeGreaterThan(gameRequestsBefore);
    expect(mockApi.lastRequest('POST', '/api/sync/steam')?.query.profileId).toBe('steam-1');
  });

  test('disables Edit and Sync Now while backup or restore is running', async ({
    page,
    mockApi,
  }) => {
    mockApi.state.backup = {
      current: { jobId: 'backup-1', status: 'preparing', progress: 10, message: 'Preparing...' },
      lastCompleted: null,
      ready: false,
    };
    await page.goto('/xbox/?profileId=xbox-1');
    await expect(page.locator('main a', { hasText: 'Edit' })).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('button', { name: 'Sync Now' })).toBeDisabled();
  });

  test('loads Xbox and PlayStation libraries with their platform accents and profile IDs', async ({
    page,
  }) => {
    await page.goto('/xbox/?profileId=xbox-1');
    await expect(page.getByRole('heading', { name: 'Xbox Achievements' })).toBeVisible();
    await expect(page.locator('p.eyebrow').first()).toHaveText('XBL-NOVA');
    await expect(page.getByText('Halo Infinite')).toBeVisible();

    await page.goto('/playstation/?profileId=ps-1');
    await expect(page.getByRole('heading', { name: 'PlayStation Trophies' })).toBeVisible();
    await expect(page.locator('p.eyebrow').first()).toHaveText('PSN-NOVA');
    await expect(page.getByText('God of War Ragnarök')).toBeVisible();
    await expect(page.getByText('Platinum', { exact: true })).toBeVisible();
  });

  test('shows an API error alert without crashing', async ({ page, mockApi }) => {
    mockApi.failNext('GET', '/api/games', 500, { error: 'Server down' }, 6);
    await page.goto('/steam/?profileId=steam-1');
    await expect(page.getByText('API error: Internal Server Error')).toBeVisible();
    await expect(page.getByText('No Steam games found. Try syncing your profile.')).toBeVisible();
  });

  const emptyStates: Array<{ platform: Platform; title: string; label: string }> = [
    { platform: 'steam', title: 'No Steam profile yet', label: 'Add Steam Profile' },
    { platform: 'xbox', title: 'No Xbox profile yet', label: 'Add Xbox Profile' },
    { platform: 'playstation', title: 'No PlayStation profile yet', label: 'Add PlayStation Profile' },
  ];

  for (const { platform, title, label } of emptyStates) {
    test(`shows the ${platform} no-profile empty state`, async ({ page, mockApi }) => {
      mockApi.state.profiles = [];
      await page.goto(`/${platform}/`);
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      const addLink = page.getByRole('link', { name: label });
      await expect(addLink).toHaveAttribute('href', `/setup?platform=${platform}`);
    });
  }
});
