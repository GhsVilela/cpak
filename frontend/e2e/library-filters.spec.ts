import { test, expect } from './support/test';
import { addGeneratedGames } from './support/mockApi';

const gridTitles = (page: import('@playwright/test').Page) =>
  page.locator('[data-testid="game-grid"] h3');

test.describe('library search, filters, sorting and pagination', () => {
  test('search debounces requests, filters tiles, and clears correctly', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/steam/?profileId=steam-1');
    await expect(gridTitles(page)).toHaveCount(7);

    await page.getByPlaceholder('Search games...').fill('Hollow');
    await expect
      .poll(() =>
        mockApi.requestsFor('GET', '/api/games').some((request) => request.query.search === 'Hollow'),
      )
      .toBe(true);
    await expect(gridTitles(page)).toHaveText(['Hollow Knight']);
    await expect(page.getByText('Terraria')).toHaveCount(0);

    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(gridTitles(page)).toHaveCount(7);
  });

  test('Steam completion filters are mutually exclusive and combine with Show Hidden', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/steam/?profileId=steam-1');
    const only100 = page.getByRole('switch', { name: '100% Only' });
    const completedOnly = page.getByRole('switch', { name: 'Completed Only' });
    const showHidden = page.getByRole('switch', { name: 'Show Hidden' });

    await only100.click();
    await expect(only100).toHaveAttribute('aria-checked', 'true');
    await expect(gridTitles(page)).toHaveText(['Terraria']);
    await expect.poll(() => mockApi.lastRequest('GET', '/api/games')?.query.onlyCompleted).toBe('true');

    await completedOnly.click();
    await expect(only100).toHaveAttribute('aria-checked', 'false');
    await expect(completedOnly).toHaveAttribute('aria-checked', 'true');
    await expect
      .poll(() => mockApi.lastRequest('GET', '/api/games')?.query.onlyBaseCompleted)
      .toBe('true');
    await expect(gridTitles(page)).toHaveText(['Terraria']);

    await only100.click();
    await expect(only100).toHaveAttribute('aria-checked', 'true');
    await expect(completedOnly).toHaveAttribute('aria-checked', 'false');
    await expect
      .poll(() => mockApi.lastRequest('GET', '/api/games')?.query.onlyBaseCompleted)
      .toBeUndefined();

    await only100.click();
    await expect(gridTitles(page)).toHaveCount(7);
    await showHidden.click();
    await expect(gridTitles(page)).toHaveCount(8);
    await expect(page.getByText('Portal 2')).toBeVisible();
    await expect
      .poll(() => mockApi.lastRequest('GET', '/api/games')?.query.excludeHidden)
      .toBeUndefined();
  });

  test('Xbox library supports generation, Mythic and completion filters', async ({ page, mockApi }) => {
    await page.goto('/xbox/?profileId=xbox-1');
    const generationSelect = page
      .locator('select')
      .filter({ has: page.locator('option', { hasText: 'Xbox 360' }) });

    await generationSelect.selectOption('Xbox360');
    await expect(gridTitles(page)).toHaveText(['Halo 3']);
    await expect
      .poll(() =>
        mockApi.requestsFor('GET', '/api/games').some((request) => request.query.device === 'Xbox360'),
      )
      .toBe(true);

    await generationSelect.selectOption('PlayAnywhere');
    await expect
      .poll(() =>
        mockApi.requestsFor('GET', '/api/games').some((request) => request.query.device === 'PlayAnywhere'),
      )
      .toBe(true);
    await expect(gridTitles(page)).toHaveText(['Forza Horizon 5', 'Halo Infinite', 'Starfield']);

    await generationSelect.selectOption('');
    await page.getByRole('switch', { name: 'Mythic Only' }).click();
    await expect(gridTitles(page)).toHaveText(['Forza Horizon 5']);
    await expect
      .poll(() =>
        mockApi.requestsFor('GET', '/api/games').some((request) => request.query.onlyMythic === 'true'),
      )
      .toBe(true);

    await page.getByRole('switch', { name: '100% Only' }).click();
    await expect(page.getByRole('switch', { name: 'Mythic Only' })).toHaveAttribute('aria-checked', 'false');
    await expect(gridTitles(page)).toHaveText(['Forza Horizon 5']);
    await expect
      .poll(() =>
        mockApi
          .requestsFor('GET', '/api/games')
          .some((request) => request.query.onlyCompleted === 'true' && !request.query.onlyMythic),
      )
      .toBe(true);
  });

  test('PlayStation library supports generation, Platinum and completion filters', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/playstation/?profileId=ps-1');
    const generationSelect = page
      .locator('select')
      .filter({ has: page.locator('option', { hasText: 'PS Vita' }) });

    await generationSelect.selectOption('PS4');
    await expect
      .poll(() =>
        mockApi.requestsFor('GET', '/api/games').some((request) => request.query.device === 'PS4'),
      )
      .toBe(true);
    await expect(gridTitles(page)).toHaveCount(2);
    await expect(page.getByText('Bloodborne')).toBeVisible();
    await expect(page.getByText('God of War Ragnarök')).toHaveCount(0);

    await generationSelect.selectOption('');
    const platinumOnly = page.getByRole('switch', { name: 'Platinum Only' });
    await platinumOnly.click();
    await expect(gridTitles(page)).toHaveCount(2);
    await expect(page.getByText('God of War Ragnarök')).toBeVisible();
    await expect(page.getByText('Astro Bot')).toBeVisible();
    await expect
      .poll(() =>
        mockApi.requestsFor('GET', '/api/games').some((request) => request.query.onlyPlatinum === 'true'),
      )
      .toBe(true);

    await page.getByRole('switch', { name: '100% Only' }).click();
    await expect(platinumOnly).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByText('No 100% completed PlayStation games yet.')).toBeVisible();
  });

  test('sorting by title changes tile order and requests the right sort parameters', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/steam/?profileId=steam-1');
    const sortSelect = page
      .locator('select')
      .filter({ has: page.locator('option', { hasText: 'Completion %' }) });
    const orderSelect = page
      .locator('select')
      .filter({ has: page.locator('option', { hasText: 'Descending' }) });

    await sortSelect.selectOption('title');
    await orderSelect.selectOption('asc');
    await expect
      .poll(() =>
        mockApi
          .requestsFor('GET', '/api/games')
          .some((request) => request.query.sortBy === 'title' && request.query.sortOrder === 'asc'),
      )
      .toBe(true);
    await expect(gridTitles(page)).toHaveText([
      'Celeste',
      'Disco Elysium',
      'Hades',
      'Hollow Knight',
      'Outer Wilds',
      'Stardew Valley',
      'Terraria',
    ]);

    await orderSelect.selectOption('desc');
    await expect
      .poll(() =>
        mockApi
          .requestsFor('GET', '/api/games')
          .some((request) => request.query.sortBy === 'title' && request.query.sortOrder === 'desc'),
      )
      .toBe(true);
    await expect(gridTitles(page)).toHaveText([
      'Terraria',
      'Stardew Valley',
      'Outer Wilds',
      'Hollow Knight',
      'Hades',
      'Disco Elysium',
      'Celeste',
    ]);
  });

  test('view mode switches between Grid, List and Hero and persists after reload', async ({
    page,
  }) => {
    await page.goto('/steam/?profileId=steam-1');
    await expect(page.getByTestId('game-grid')).toBeVisible();

    await page.getByTitle('List').click();
    await expect(page.getByTitle('List')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('game-grid')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('cpak-view-mode-steam'))).toBe('list');

    await page.reload();
    await expect(page.getByTitle('List')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('game-grid')).toHaveCount(0);

    await page.getByTitle('Hero').click();
    await expect(page.getByTitle('Hero')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => localStorage.getItem('cpak-view-mode-steam'))).toBe('hero');
    await page.reload();
    await expect(page.getByTitle('Hero')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Hollow Knight')).toBeVisible();
  });

  test('pagination changes pages and per-page size, persists page in URL and resets on per-page change', async ({
    page,
    mockApi,
  }) => {
    addGeneratedGames(mockApi.state, 'steam', 'steam-1', 55, 'Bonus');
    await page.goto('/steam/?profileId=steam-1');
    await expect(page.getByText('Showing 1–62 of 62 total games')).toBeVisible();

    await page.getByLabel('Items per page').selectOption('50');
    await expect(page).toHaveURL(/perPage=50/);
    await expect(page.getByText('Showing 1–50 of 62 total games')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();

    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.getByText('Showing 51–62 of 62 total games')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();

    mockApi.requests = [];
    await page.reload();
    await expect(page.getByText('Showing 51–62 of 62 total games')).toBeVisible();
    expect(
      mockApi.requestsFor('GET', '/api/games').some((request) => request.query.offset === '50'),
    ).toBe(true);

    await page.getByLabel('Items per page').selectOption('100');
    await expect(page.getByText('Showing 1–62 of 62 total games')).toBeVisible();
    await expect(page).not.toHaveURL(/page=2/);
  });
});
