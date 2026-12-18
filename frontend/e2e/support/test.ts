import { test as base, expect } from '@playwright/test';
import { MockApi } from './mockApi';
import { FIXED_NOW } from './data';

export const test = base.extend<{ mockApi: MockApi }>({
  mockApi: [
    async ({ page }, use) => {
      const api = new MockApi();
      await page.clock.setFixedTime(FIXED_NOW);
      await api.install(page);
      await use(api);
    },
    { auto: true },
  ],
});

export { expect };
