import type { Page } from '@playwright/test';
import { test, expect } from './support/test';

const rowFor = (page: Page, heading: string) =>
  page
    .getByRole('heading', { name: heading, exact: true })
    .locator('xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " rounded-2xl ")][1]');

const groupButton = (page: Page, name: string) =>
  page.locator('button').filter({ hasText: name }).first();

test.describe('game detail pages', () => {
  test('Steam grouped game shows banner, stats, collapsible groups, rarity and archived achievements', async ({
    page,
  }) => {
    await page.goto('/steam/game?id=1001&profileId=steam-1');

    const hero = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Hollow Knight', level: 1 }),
    });
    await expect(hero).toBeVisible();
    await expect(hero.locator('img[alt=""]')).toHaveAttribute(
      'src',
      '/api/icons/mock/steam/hollow-knight-hero.svg',
    );
    await expect(hero.locator('img[alt="Hollow Knight"]')).toBeVisible();
    await expect(hero).toContainText('3 / 6');
    await expect(hero).toContainText('22h 30m');
    await expect(hero).toContainText('5 days ago');

    const baseGroup = groupButton(page, 'Base Game');
    const dlcGroup = groupButton(page, 'The Lost Chapters');
    await expect(baseGroup).toHaveAttribute('aria-expanded', 'false');
    await expect(dlcGroup).toHaveAttribute('aria-expanded', 'false');
    await expect(baseGroup).toContainText('2 / 3');
    await expect(dlcGroup).toContainText('1 / 3');
    await expect(page.getByText('First Steps')).toHaveCount(0);

    await baseGroup.click();
    await expect(baseGroup).toHaveAttribute('aria-expanded', 'true');
    const firstSteps = rowFor(page, 'First Steps');
    await expect(firstSteps).toBeVisible();
    await expect(firstSteps).toContainText('72.4% of players unlocked this');
    const unlockedRow = rowFor(page, 'Rare Collector');
    await expect(unlockedRow).toContainText('Unlocked:');
    await expect(unlockedRow).toContainText('4.2% of players unlocked this · Rare');
    const lockedRow = rowFor(page, 'Untouchable');
    expect(await lockedRow.getAttribute('class')).toContain('bg-white/[0.018]');
    await expect(lockedRow).toContainText('1.8% of players unlocked this · Ultra Rare');

    // Unlocked rows must not change styling on hover.
    const beforeHover = await unlockedRow.evaluate((el) => {
      const style = getComputedStyle(el);
      return `${style.backgroundColor}|${style.borderColor}`;
    });
    await unlockedRow.hover();
    const afterHover = await unlockedRow.evaluate((el) => {
      const style = getComputedStyle(el);
      return `${style.backgroundColor}|${style.borderColor}`;
    });
    expect(afterHover).toBe(beforeHover);

    const archivedGroup = groupButton(page, 'Archived / Removed by developer');
    await expect(archivedGroup).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByText('Removed Trial')).toHaveCount(0);
    await archivedGroup.click();
    await expect(page.getByRole('heading', { name: 'Removed Trial', exact: true })).toBeVisible();

    await dlcGroup.click();
    await expect(page.getByRole('heading', { name: 'Master of the Arena', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Second Wind', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Perfect Run', exact: true })).toBeVisible();
  });

  test('Steam flat game renders unlocked/locked/archived lists and omits the banner without hero art', async ({
    page,
    mockApi,
  }) => {
    const celeste = mockApi.state.games.find((game) => game._id === 's2')!;
    celeste.heroImagePath = undefined;

    await page.goto('/steam/game?id=1002&profileId=steam-1');
    const hero = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Celeste', level: 1 }),
    });
    await expect(hero).toBeVisible();
    await expect(hero.locator('img[alt=""]')).toHaveCount(0);
    await expect(hero.getByText('C', { exact: true })).toHaveCount(0);
    await expect(hero.locator('img[alt="Celeste"]')).toBeVisible();

    await expect(page.getByRole('heading', { name: 'Unlocked (1)', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Locked (1)', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Archived / Removed by developer (1)' })).toBeVisible();
    const unlocked = rowFor(page, 'Summit');
    await expect(unlocked).toContainText('45.2% of players unlocked this');
    await expect(rowFor(page, 'Golden Strawberry')).toContainText('2.1% of players unlocked this · Rare');
    await expect(page.getByRole('heading', { name: 'Removed Celeste Trial' })).toBeVisible();
    await expect(page.locator('main [aria-expanded]')).toHaveCount(0);
  });

  test('Steam detail shows ownership source and fetch warning', async ({ page, mockApi }) => {
    const game = mockApi.state.games.find((item) => item._id === 's1')!;
    game.ownershipSource = 'played_history';
    game.achievementsFetchFailed = true;

    await page.goto('/steam/game?id=1001&profileId=steam-1');
    await expect(page.getByText('Revoked License')).toBeVisible();
    await expect(page.getByText('Achievement data unavailable')).toBeVisible();
    await expect(page.getByText('This game appears in your play history')).toBeVisible();
  });

  test('Xbox detail shows gamified stats and grouped achievements with gamerscore', async ({
    page,
  }) => {
    await page.goto('/xbox/game?id=2001&profileId=xbox-1');

    const hero = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Halo Infinite', level: 1 }),
    });
    await expect(hero).toBeVisible();
    await expect(hero).toContainText('2 / 4');
    await expect(hero).toContainText('150 / 225');
    await expect(hero).toContainText('20h 50m');
    await expect(hero).not.toContainText('Mythic');

    const baseGroup = groupButton(page, 'Base Game');
    const dlcGroup = groupButton(page, 'DLC / Update');
    await expect(baseGroup).toHaveAttribute('aria-expanded', 'false');
    await expect(dlcGroup).toHaveAttribute('aria-expanded', 'false');
    await expect(baseGroup).toContainText('50 / 75 G');
    await expect(dlcGroup).toContainText('100 / 150 G');

    await baseGroup.click();
    const unlocked = rowFor(page, 'First Blood');
    await expect(unlocked).toContainText('50 G');
    await expect(unlocked).toContainText('4.2% of players unlocked this · Rare');
    const locked = rowFor(page, 'Locked Base Achievement');
    await expect(locked).toContainText('25G');
    await expect(locked).toContainText('63.7% of players unlocked this');
    await expect(page.getByRole('heading', { name: 'DLC Achievement', exact: true })).toHaveCount(0);

    await dlcGroup.click();
    await expect(page.getByRole('heading', { name: 'DLC Achievement', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Locked DLC Achievement', exact: true })).toBeVisible();
  });

  test('PlayStation detail shows trophy grades, hidden trophies, groups and rarity', async ({ page }) => {
    await page.goto('/playstation/game?id=3001&profileId=ps-1');

    const hero = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'God of War Ragnarök', level: 1 }),
    });
    await expect(hero).toBeVisible();
    await expect(hero).toContainText('3 / 7');
    await expect(hero).toContainText('Grades');

    const baseGroup = groupButton(page, 'Base Game');
    const ngPlusGroup = groupButton(page, 'New Game+');
    await expect(baseGroup).toHaveAttribute('aria-expanded', 'false');
    await expect(baseGroup.getByTestId('trophy-counts')).toBeVisible();
    await expect(ngPlusGroup.getByTestId('trophy-counts')).toBeVisible();

    await baseGroup.click();
    const platinum = rowFor(page, 'Platinum Trophy');
    await expect(platinum).toContainText('2.9% of players unlocked this · Ultra Rare');
    await expect(page.getByRole('heading', { name: 'Hidden Trophy', exact: true })).toBeVisible();
    await expect(page.getByText('Secret trophy')).toBeVisible();
    expect(await rowFor(page, 'Silver Trophy').getAttribute('class')).toContain('bg-white/[0.018]');

    await ngPlusGroup.click();
    await expect(page.getByRole('heading', { name: 'New Game Plus Gold', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'New Game Plus Silver', exact: true })).toBeVisible();
  });

  test('PlayStation flat list keeps no group toggles and a single group auto-expands', async ({
    page,
    mockApi,
  }) => {
    await page.goto('/playstation/game?id=3002&profileId=ps-1');
    await expect(page.getByRole('heading', { name: 'Unlocked (1)', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Locked (1)', exact: true })).toBeVisible();
    await expect(page.locator('main [aria-expanded]')).toHaveCount(0);

    const astro = mockApi.state.games.find((game) => game._id === 'p2')!;
    astro.hasAchievementGroups = true;
    for (const achievement of mockApi.state.achievements.filter((item) => item.gameId === 'p2')) {
      achievement.groupId = '0';
      achievement.groupName = 'Base Game';
      achievement.groupOrder = 0;
    }

    await page.goto('/playstation/game?id=3002&profileId=ps-1');
    const group = groupButton(page, 'Base Game');
    await expect(group).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('heading', { name: 'Rescue Bot', exact: true })).toBeVisible();
  });

  test('detail page error state offers a working back action', async ({ page }) => {
    await page.goto('/steam/game?id=does-not-exist&profileId=steam-1');
    await expect(page.locator('main [role="alert"]')).toContainText('API error');
    await page.getByRole('button', { name: 'Back to games' }).click();
    await expect(page).toHaveURL(/\/steam\/\?profileId=steam-1$/);
  });
});
