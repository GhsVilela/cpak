import { test, expect } from './support/test';

test.describe('Edit Profile page', () => {
  test('Steam profile saves display name and API key, respects returnTo, and shows not-found state', async ({
    page,
    mockApi,
  }) => {
    const returnTo = encodeURIComponent('/steam/?profileId=steam-1');
    await page.goto(`/settings/edit?id=steam-1&returnTo=${returnTo}`);
    await expect(page.getByRole('heading', { name: 'Edit Profile' })).toBeVisible();
    await expect(page.locator('main header')).toContainText('Nova · 76561198000000001');

    const displayName = page.locator('#displayName');
    const saveProfile = page.getByRole('button', { name: 'Save Profile Data' });
    await expect(displayName).toHaveValue('Nova');
    await expect(saveProfile).toBeDisabled();

    await displayName.fill('Nova Prime');
    await expect(saveProfile).toBeEnabled();
    await saveProfile.click();
    await expect(page.getByText('Display name updated successfully!')).toBeVisible();
    await expect
      .poll(() => mockApi.lastRequest('PATCH', '/api/profiles/steam-1')?.body)
      .toEqual({ displayName: 'Nova Prime' });
    await expect(page.locator('main header')).toContainText('Nova Prime · 76561198000000001');
    await expect(saveProfile).toBeDisabled();

    const apiKey = page.locator('#apiKey');
    const saveToken = page.getByRole('button', { name: 'Save Token' });
    await expect(saveToken).toBeDisabled();
    await apiKey.fill('new-steam-api-key');
    await expect(apiKey).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show API key' }).click();
    await expect(apiKey).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide API key' }).click();
    await expect(apiKey).toHaveAttribute('type', 'password');

    await saveToken.click();
    await expect(page.getByText('Steam API key updated successfully!')).toBeVisible();
    await expect
      .poll(() => mockApi.lastRequest('PATCH', '/api/profiles/steam-1')?.body)
      .toEqual({ credentials: { steamApiKey: 'new-steam-api-key' } });
    await expect(apiKey).toHaveValue('');

    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/steam\/\?profileId=steam-1$/);

    await page.goto('/settings/edit?id=does-not-exist');
    await expect(page.getByText('Profile not found')).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/?$/);
  });

  test('Xbox profile edit shows only profile data (no token or PlayStation import sections)', async ({
    page,
  }) => {
    await page.goto('/settings/edit?id=xbox-1');
    await expect(page.getByRole('heading', { name: 'Edit Profile' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Profile Data' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Token' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Import Backup' })).toHaveCount(0);
    await expect(page.locator('#apiKey')).toHaveCount(0);
    await expect(page.locator('#npssoToken')).toHaveCount(0);
  });

  test('PlayStation profile saves a fresh NPSSO token', async ({ page, mockApi }) => {
    await page.goto('/settings/edit?id=ps-1');
    await expect(page.getByRole('heading', { name: 'Edit Profile' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Token' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Import Backup' })).toBeVisible();
    await expect(page.getByText('How to get a new NPSSO token:')).toBeVisible();
    await expect(page.getByRole('link', { name: 'store.playstation.com' })).toHaveAttribute(
      'href',
      'https://store.playstation.com/',
    );
    await expect(
      page.getByRole('link', { name: 'ca.account.sony.com/api/v1/ssocookie' }),
    ).toHaveAttribute('href', 'https://ca.account.sony.com/api/v1/ssocookie');

    const token = page.locator('#npssoToken');
    const saveToken = page.getByRole('button', { name: 'Save Token' });
    await expect(saveToken).toBeDisabled();
    await token.fill('fresh-npsso-token');
    await page.getByRole('button', { name: 'Show NPSSO token' }).click();
    await expect(token).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide NPSSO token' }).click();
    await expect(token).toHaveAttribute('type', 'password');

    await saveToken.click();
    await expect(page.getByText('NPSSO token updated successfully!')).toBeVisible();
    await expect
      .poll(() => mockApi.lastRequest('PATCH', '/api/profiles/ps-1')?.body)
      .toEqual({ npssoToken: 'fresh-npsso-token' });
    await expect(token).toHaveValue('');
  });

  test('PlayStation trophy backup import validates, uploads, shows inline result, and supports error retry', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/settings/edit?id=ps-1');
    const section = page.getByTestId('trophy-backup-section');

    await expect(section.getByRole('button', { name: 'Choose File' })).toBeDisabled();
    await expect(section.getByRole('button', { name: /PlayStation 4/ })).toBeDisabled();
    await section.getByRole('button', { name: /PlayStation 5/ }).click();
    await expect(section.getByRole('button', { name: 'Confirm Import' })).toBeDisabled();

    const fileInput = section.getByTestId('trophy-backup-input');
    await fileInput.setInputFiles({
      name: 'backup.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from('mock zip'),
    });
    await expect(section.getByTestId('trophy-backup-selected-file')).toHaveText('backup.zip');
    await section.getByRole('button', { name: 'Remove' }).click();
    await expect(section.getByTestId('trophy-backup-selected-file')).toHaveCount(0);

    await fileInput.setInputFiles({
      name: 'backup.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from('mock zip'),
    });
    mockApi.state.trophyImportResult = {
      imported: [
        { gameId: 'npwr1', title: 'Imported Game', trophiesTotal: 40, trophiesUnlocked: 12 },
      ],
      updated: [],
      skipped: [{ gameId: 'npwr2', reason: 'already-tracked' }],
      ignored: [{ file: 'empty.dat', reason: 'no progress' }],
      errors: [{ file: 'bad.dat', error: 'corrupt' }],
    };

    await section.getByRole('button', { name: 'Confirm Import' }).click();
    const result = section.getByTestId('trophy-backup-result');
    await expect(result).toBeVisible();
    await expect(result).toContainText('Imported 1 game (12 trophies earned)');
    await expect(result).toContainText('Imported Game — 12/40 trophies');
    await expect(result).toContainText('Skipped 1 already tracked');
    await expect(result).toContainText('1 file could not be imported');
    expect(mockApi.lastRequest('POST', '/api/playstation/trophy-backup/import')?.query.profileId).toBe('ps-1');

    // Error path with Try again.
    mockApi.failNext(
      'POST',
      '/api/playstation/trophy-backup/import',
      400,
      { error: 'Invalid backup file' },
    );
    await section.getByRole('button', { name: 'Import Another Backup' }).click();
    await section.getByTestId('trophy-backup-input').setInputFiles({
      name: 'broken.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from('broken'),
    });
    await section.getByRole('button', { name: 'Confirm Import' }).click();
    await expect(section.getByText('Invalid backup file')).toBeVisible();
    mockApi.state.trophyImportResult = {
      imported: [],
      updated: [],
      skipped: [],
      ignored: [],
      errors: [],
    };
    await section.getByRole('button', { name: 'Try again' }).click();
    await expect(section.getByTestId('trophy-backup-result')).toContainText(
      'No new games were imported.',
    );
  });
});
