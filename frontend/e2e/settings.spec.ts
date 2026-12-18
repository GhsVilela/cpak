import type { Page } from '@playwright/test';
import { test, expect } from './support/test';

const profileCard = (page: Page, profileId: string) =>
  page
    .getByText(`Profile ID: ${profileId}`)
    .locator('xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " rounded-2xl ")][1]');

test.describe('Settings page', () => {
  test('renders sections and profiles, and Add Profile navigates to setup', async ({ page }) => {
    await page.goto('/settings/');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
    for (const heading of [
      'Image Providers',
      'Automatic Sync Scheduler',
      'Xbox OAuth Settings',
      'Backup & Restore',
      'Profiles',
    ]) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
    await expect(page.getByText('Profile ID: 76561198000000001')).toBeVisible();
    await expect(page.getByText('Profile ID: XBL-NOVA')).toBeVisible();
    await expect(page.getByText('Profile ID: PSN-NOVA')).toBeVisible();

    await page.getByRole('button', { name: 'Add Profile' }).click();
    await expect(page).toHaveURL(/\/setup\/?$/);
    await expect(page.getByRole('heading', { name: 'Add Account' })).toBeVisible();
  });

  test('Image Providers validates, saves secrets and marks credentials configured', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/settings/');
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Save Image Settings' }).click();
    await expect(page.getByText('Please enter at least one image provider setting')).toBeVisible();

    const steamGrid = page.getByPlaceholder('SteamGridDB API key');
    await steamGrid.fill('sgdb-key');
    await expect(steamGrid).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show API key' }).click();
    await expect(steamGrid).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide API key' }).click();

    await page.getByPlaceholder('IGDB Client ID').fill('igdb-client');
    const igdbSecret = page.getByPlaceholder('IGDB Client Secret');
    await igdbSecret.fill('igdb-secret');
    await page.getByRole('button', { name: 'Show Client Secret' }).click();
    await expect(igdbSecret).toHaveAttribute('type', 'text');

    await page.getByRole('button', { name: 'Save Image Settings' }).click();
    await expect(page.getByText('Image provider settings saved successfully!')).toBeVisible();
    await expect
      .poll(() => mockApi.requestsFor('PUT', '/api/settings/').length)
      .toBeGreaterThanOrEqual(3);
    expect(mockApi.state.settings.find((setting) => setting.key === 'steamgrid_api_key')).toMatchObject({
      isSecret: true,
      category: 'image_provider',
    });
    expect(mockApi.state.settings.find((setting) => setting.key === 'igdb_client_id')).toMatchObject({
      value: 'igdb-client',
    });
    await expect(page.getByText('Configured').first()).toBeVisible();
    await expect(page.getByPlaceholder('Enter new API key')).toHaveValue('');
  });

  test('scheduler toggles, preset selection, custom cron and save', async ({ page, mockApi }) => {
    await page.goto('/settings/');
    await page.waitForLoadState('networkidle');
    const toggle = page.getByRole('switch');
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    const schedule = page.getByRole('combobox');

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await schedule.selectOption('0 */6 * * *');
    await expect(page.locator('p', { hasText: 'Every 6 hours' })).toBeVisible();
    await expect(page.locator('p', { hasText: '0 */6 * * *' })).toBeVisible();

    await schedule.selectOption('custom');
    const customInput = page.getByPlaceholder('0 3 * * *');
    await expect(customInput).toBeVisible();
    await customInput.fill('15 4 * * *');
    await expect(page.getByText('Custom Schedule:')).toBeVisible();
    await expect(page.getByText('Runs every day at 4:15 AM')).toBeVisible();

    await page.getByRole('button', { name: 'Save Scheduler Settings' }).click();
    await expect(page.getByText('Scheduler settings saved successfully!')).toBeVisible();
    await expect
      .poll(() =>
        mockApi.requestsFor('PUT', '/api/settings/').some((request) => {
          const setting = mockApi.state.settings.find((item) => item.key === 'scheduler_cron');
          return request.path === '/api/settings/scheduler_cron' && setting?.value === '15 4 * * *';
        }),
      )
      .toBe(true);
    expect(mockApi.state.settings.find((setting) => setting.key === 'scheduler_enabled')?.value).toBe(
      'true',
    );
  });

  test('Xbox OAuth settings save credentials and reveal the secret, and guide link is present', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/settings/');
    await page.waitForLoadState('networkidle');
    await page.getByPlaceholder('xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx').fill('client-123');
    const secret = page.getByPlaceholder('Client secret value');
    await secret.fill('secret-456');
    await page.getByRole('button', { name: 'Show secret' }).click();
    await expect(secret).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide secret' }).click();
    await page
      .getByPlaceholder('http://localhost:8000/api/auth/xbox/callback')
      .fill('http://localhost:3100/api/auth/xbox/callback');

    await page.getByRole('button', { name: 'Save Xbox Settings' }).click();
    await expect(page.getByText('Xbox settings saved successfully!')).toBeVisible();
    expect(mockApi.state.settings.find((setting) => setting.key === 'xbox_client_id')?.value).toBe(
      'client-123',
    );
    expect(
      mockApi.state.settings.find((setting) => setting.key === 'xbox_client_secret'),
    ).toMatchObject({ isSecret: true, category: 'auth' });
    expect(mockApi.state.settings.find((setting) => setting.key === 'xbox_redirect_uri')?.value).toBe(
      'http://localhost:3100/api/auth/xbox/callback',
    );
    const guideLink = page.getByRole('link', { name: 'Setup Guide' }).first();
    await expect(guideLink).toHaveAttribute('href', '/xbox-guide');
  });

  test('Xbox OAuth secret and redirect URI can be removed for device-code sign-in', async ({
    page,
    mockApi,
  }) => {
    mockApi.state.settings.push(
      { key: 'xbox_client_id', value: 'client-123', category: 'auth' },
      { key: 'xbox_client_secret', category: 'auth', isSecret: true },
      { key: 'xbox_redirect_uri', value: 'http://localhost:8000/api/auth/xbox/callback', category: 'auth' },
    );
    await page.goto('/settings/');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('button', { name: 'Remove Xbox client secret' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove Xbox redirect URI' })).toBeVisible();

    await page.getByRole('button', { name: 'Remove Xbox client secret' }).click();
    await expect(page.getByText('Xbox client secret removed')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove Xbox client secret' })).toHaveCount(0);
    expect(mockApi.requestsFor('DELETE', '/api/settings/xbox_client_secret')).toHaveLength(1);

    await page.getByRole('button', { name: 'Remove Xbox redirect URI' }).click();
    await expect(page.getByText('Xbox redirect URI removed')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove Xbox redirect URI' })).toHaveCount(0);
    expect(mockApi.requestsFor('DELETE', '/api/settings/xbox_redirect_uri')).toHaveLength(1);
    expect(mockApi.state.settings.some((setting) => setting.key === 'xbox_client_secret')).toBe(false);
    expect(mockApi.state.settings.some((setting) => setting.key === 'xbox_redirect_uri')).toBe(false);

    await page.goto('/setup/?platform=xbox');
    const signIn = page.getByRole('button', { name: 'Sign in with Xbox (code)' });
    await expect(signIn).toBeVisible();
    await expect(signIn).toBeEnabled();
  });

  test('clearing the Xbox redirect URI and saving removes it', async ({ page, mockApi }) => {
    mockApi.state.settings.push(
      { key: 'xbox_client_id', value: 'client-123', category: 'auth' },
      { key: 'xbox_redirect_uri', value: 'http://localhost:8000/api/auth/xbox/callback', category: 'auth' },
    );
    await page.goto('/settings/');
    await page.waitForLoadState('networkidle');
    const redirect = page.locator('#xbox-redirect-uri');
    await expect(redirect).toHaveValue('http://localhost:8000/api/auth/xbox/callback');
    await redirect.fill('');
    await page.getByRole('button', { name: 'Save Xbox Settings' }).click();
    await expect(page.getByText('Xbox settings saved successfully!')).toBeVisible();
    await expect
      .poll(() => mockApi.state.settings.some((setting) => setting.key === 'xbox_redirect_uri'))
      .toBe(false);
    await expect(page.getByRole('button', { name: 'Remove Xbox redirect URI' })).toHaveCount(0);
  });

  test('backup can be created, progresses to ready, and downloaded', async ({ page, mockApi }) => {
    await page.goto('/settings/');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { name: 'Backup & Restore' })).toBeVisible();

    mockApi.queueBackupStatus([
      {
        current: {
          jobId: 'backup-1',
          status: 'preparing',
          progress: 40,
          message: 'Preparing backup...',
        },
        lastCompleted: null,
        ready: false,
      },
      {
        current: null,
        lastCompleted: {
          completedAt: '2026-12-15T12:00:04.000Z',
          jobId: 'backup-1',
        },
        ready: true,
      },
    ]);

    await page.getByRole('button', { name: 'Create Backup' }).click();
    await expect(page.getByText('Backup started successfully')).toBeVisible();
    await expect(page.getByText('Backup completed successfully!')).toBeVisible({ timeout: 8_000 });
    await expect(page.getByText('Backup ready for download')).toBeVisible();
    expect(mockApi.requestsFor('POST', '/api/backup/start')).toHaveLength(1);

    await page.getByRole('button', { name: 'Download Backup' }).click();
    await expect(page.getByRole('heading', { name: 'Download Backup' })).toBeVisible();
    await expect(page.getByText('Backup downloaded successfully')).toBeVisible({ timeout: 8_000 });
    expect(mockApi.requestsFor('GET', '/api/backup/download/backup-1')).toHaveLength(1);
  });

  test('backup and restore in-progress states can both be cancelled', async ({ page, mockApi }) => {
    mockApi.state.backup = {
      current: {
        jobId: 'backup-1',
        status: 'preparing',
        progress: 30,
        message: 'Preparing backup...',
      },
      lastCompleted: null,
      ready: false,
    };
    mockApi.state.restore = {
      current: {
        jobId: 'restore-1',
        status: 'restoring',
        progress: 50,
        message: 'Restoring database records...',
      },
      lastCompleted: null,
      lastFailed: null,
    };

    await page.goto('/settings/');
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('Preparing backup...')).toBeVisible();
    await expect(page.getByText('Restoring database records...')).toBeVisible();
    const xboxCard = profileCard(page, 'XBL-NOVA');
    await expect(xboxCard.getByRole('button', { name: 'Sync Now' })).toBeDisabled();
    await expect(xboxCard.getByRole('button', { name: 'Delete' })).toBeDisabled();

    await page.getByRole('button', { name: 'Cancel' }).first().click();
    await expect(page.getByText('Backup cancelled successfully')).toBeVisible();
    await expect(page.getByText('Preparing backup...')).toHaveCount(0);
    expect(mockApi.requestsFor('DELETE', '/api/backup/cancel/backup-1')).toHaveLength(1);

    await page.getByRole('button', { name: 'Cancel' }).first().click();
    await expect(page.getByText('Restore cancelled successfully')).toBeVisible();
    await expect(page.getByText('Restoring database records...')).toHaveCount(0);
    expect(mockApi.requestsFor('DELETE', '/api/backup/restore/cancel/restore-1')).toHaveLength(1);
    await expect(xboxCard.getByRole('button', { name: 'Sync Now' })).toBeEnabled();
  });

  test('restore upload starts a job, shows progress modal and completes via polling', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/settings/');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { name: 'Backup & Restore' })).toBeVisible();

    mockApi.queueRestoreStatus([
      {
        current: {
          jobId: 'restore-1',
          status: 'restoring',
          progress: 50,
          message: 'Restoring database records...',
        },
        lastCompleted: null,
        lastFailed: null,
      },
      {
        current: null,
        lastCompleted: {
          completedAt: '2026-12-15T12:00:05.000Z',
          metadata: { profiles: 2, games: 4, achievements: 8, settings: 1, images: 3 },
        },
        lastFailed: null,
      },
    ]);

    await page.locator('input[type="file"][accept*=".zip"]').setInputFiles({
      name: 'cpak-backup.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from('mock zip content'),
    });

    await expect(page.getByRole('heading', { name: 'Upload Backup' })).toBeVisible();
    await expect(page.getByText('Restore completed successfully!')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Last restore:/)).toBeVisible();
    await expect(page.getByText(/Restored 1 settings, 2 profiles, 4 games/)).toBeVisible();
    expect(mockApi.requestsFor('POST', '/api/backup/restore/start')).toHaveLength(1);
  });

  test('profile sync, edit link and delete confirmation work', async ({ page, mockApi }) => {
    await page.goto('/settings/');
    await page.waitForLoadState('networkidle');
    const xboxCard = profileCard(page, 'XBL-NOVA');
    await xboxCard.getByRole('button', { name: 'Sync Now' }).click();
    await expect(page.getByText('Sync started successfully')).toBeVisible();
    expect(mockApi.lastRequest('POST', '/api/sync/xbox')?.query.profileId).toBe('xbox-1');

    await expect(xboxCard.getByRole('button', { name: 'Edit' })).toBeVisible();
    const altCard = profileCard(page, '76561198000000002');
    await altCard.getByRole('button', { name: 'Delete' }).click();
    await expect(altCard.getByRole('button', { name: 'Confirm' })).toBeVisible();
    await altCard.getByRole('button', { name: 'Cancel' }).click();
    await expect(altCard.getByRole('button', { name: 'Confirm' })).toHaveCount(0);
    expect(mockApi.requestsFor('DELETE', '/api/profiles/steam-2')).toHaveLength(0);

    await altCard.getByRole('button', { name: 'Delete' }).click();
    await altCard.getByRole('button', { name: 'Confirm' }).click();
    await expect(page.getByText('Profile deleted successfully')).toBeVisible();
    await expect(profileCard(page, '76561198000000002')).toHaveCount(0);
    expect(mockApi.requestsFor('DELETE', '/api/profiles/steam-2')).toHaveLength(1);
  });
});
