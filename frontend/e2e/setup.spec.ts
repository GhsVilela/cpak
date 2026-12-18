import { test, expect } from './support/test';

test.describe('Add Account setup flows', () => {
  test('switches platform cards, updates the URL, and navigates back to Settings', async ({
    page,
  }) => {
    await page.goto('/setup/?platform=steam');
    await expect(page.getByRole('heading', { name: 'Add Account' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Steam', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { name: 'Steam Configuration' })).toBeVisible();

    await page.getByRole('button', { name: 'PlayStation', exact: true }).click();
    await expect(page).toHaveURL(/\/setup\/?\?platform=playstation$/);
    await expect(page.getByRole('button', { name: 'PlayStation', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { name: 'PlayStation Sign In' })).toBeVisible();

    await page.getByRole('button', { name: 'Xbox', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Xbox Sign In' })).toBeVisible();

    await page.getByRole('button', { name: 'Back to settings' }).click();
    await expect(page).toHaveURL(/\/settings\/?$/);
  });

  test('Steam setup validates required fields, toggles key visibility, creates profile and starts sync', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/setup/?platform=steam');
    await page.getByRole('button', { name: 'Setup Steam Profile' }).click();
    await expect(page.locator('main [role="alert"]')).toHaveText(
      'Steam API Key and Steam ID are required',
    );

    await page.locator('#steam-id').fill('76561198000000999');
    const keyInput = page.locator('#steam-api-key');
    await keyInput.fill('steam-secret-key');
    await expect(keyInput).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show API Key' }).click();
    await expect(keyInput).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide API Key' }).click();
    await expect(keyInput).toHaveAttribute('type', 'password');

    await page.getByRole('button', { name: 'Setup Steam Profile' }).click();
    await expect(page).toHaveURL(/\/steam\/\?profileId=steam-101$/);
    await expect(page.getByRole('heading', { name: 'Steam Library' })).toBeVisible();

    const createRequest = mockApi.lastRequest('POST', '/api/profiles');
    expect(createRequest?.body).toMatchObject({
      platform: 'steam',
      profileId: '76561198000000999',
      displayName: 'Steam User 76561198000000999',
      credentials: { steamApiKey: 'steam-secret-key' },
    });
    expect(mockApi.lastRequest('POST', '/api/sync/steam')?.query.profileId).toBe('steam-101');
    expect(mockApi.state.profiles.some((profile) => profile._id === 'steam-101')).toBe(true);
  });

  test('Xbox setup gates sign-in on OAuth configuration and requests the auth URL', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/setup/?platform=xbox');
    const signIn = page.getByRole('button', { name: 'Sign in with Xbox' });
    await expect(signIn).toBeDisabled();
    await expect(page.getByText(/Xbox OAuth is not configured/)).toBeVisible();

    mockApi.state.settings.push(
      { key: 'xbox_client_id', value: 'client-id', category: 'auth' },
      { key: 'xbox_client_secret', category: 'auth', isSecret: true },
      { key: 'xbox_redirect_uri', value: 'http://localhost:8000/api/auth/xbox/callback', category: 'auth' },
    );
    await page.context().route('https://login.example.test/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Mock login</body></html>' }),
    );

    await page.reload();
    await expect(signIn).toBeEnabled();
    const popupPromise = page.waitForEvent('popup');
    await signIn.click();
    const popup = await popupPromise;
    await expect(popup).toHaveURL(/^https:\/\/login\.example\.test\//);
    expect(mockApi.lastRequest('GET', '/api/auth/xbox/url')?.query.redirectTo).toBe('/xbox');
  });

  test('PlayStation setup validates NPSSO, toggles visibility, creates profile and starts sync', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/setup/?platform=playstation');
    const connect = page.getByRole('button', { name: 'Connect PlayStation Account' });
    await expect(connect).toBeDisabled();

    const tokenInput = page.locator('#npsso-token');
    await tokenInput.fill('invalid-token');
    await expect(connect).toBeEnabled();
    await connect.click();
    await expect(page.locator('main [role="alert"]')).toHaveText(
      'Invalid NPSSO token. Make sure you copied it correctly.',
    );

    await tokenInput.fill('valid-npsso-token');
    await expect(tokenInput).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show NPSSO Token' }).click();
    await expect(tokenInput).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide NPSSO Token' }).click();
    await expect(tokenInput).toHaveAttribute('type', 'password');

    await connect.click();
    await expect(page).toHaveURL(/\/playstation\/\?profileId=playstation-101$/);
    await expect(page.getByRole('heading', { name: 'PlayStation Trophies' })).toBeVisible();

    expect(mockApi.lastRequest('POST', '/api/auth/playstation/validate')?.body).toEqual({
      npssoToken: 'valid-npsso-token',
    });
    expect(mockApi.lastRequest('POST', '/api/profiles')?.body).toMatchObject({
      platform: 'playstation',
      profileId: 'ps-account-1',
      displayName: 'NovaPS',
      npssoToken: 'valid-npsso-token',
    });
    expect(mockApi.lastRequest('POST', '/api/sync/playstation')?.query.profileId).toBe('playstation-101');
  });
});
