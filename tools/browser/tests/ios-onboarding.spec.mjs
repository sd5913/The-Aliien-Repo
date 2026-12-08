import { expect, test } from '@playwright/test';
import { mockApp, pollId } from './fixtures.mjs';

async function mockStartup(page, { ios = true, localization = 'zh-Hans' } = {}) {
  await mockApp(page, { accountId: null });
  await page.addInitScript(({ ios, localization }) => {
    const completedKey = 'mock-native-onboarding-completed';
    if (ios) window.CapacitorCustomPlatform = { name: 'ios' };
    window.bothPlsBundleLocalization = localization;
    window.bothPlsNeedsOnboarding = localStorage.getItem(completedKey) !== 'yes';
    window.launchReadyCalls = 0;
    window.Capacitor = {
      PluginHeaders: [{
        name: 'AppUtilities',
        methods: ['finishLaunch', 'completeOnboarding'].map(name => ({ name, rtype: 'promise' })),
      }],
      nativePromise: async (_plugin, method) => {
        if (method === 'finishLaunch') window.launchReadyCalls++;
        if (method === 'completeOnboarding') localStorage.setItem(completedKey, 'yes');
      },
    };
  }, { ios, localization });
}

test('first iOS visit shows three localized pages and completing them keeps the guide dismissed', async ({ page }) => {
  await mockStartup(page);
  await page.goto('/');
  const onboarding = page.getByRole('main', { name: '首次使用引导' });
  await expect(onboarding.getByRole('heading')).toHaveText(/今天的小决定/);
  await expect.poll(() => page.evaluate(() => window.launchReadyCalls)).toBe(1);

  await onboarding.getByRole('button', { name: '下一步' }).click();
  await expect(onboarding.getByRole('heading')).toHaveText(/朋友拿不定主意/);
  await onboarding.getByRole('button', { name: '第 1 步，共 3 步' }).click();
  await expect(onboarding.getByRole('heading')).toHaveText(/今天的小决定/);
  await onboarding.getByRole('button', { name: '第 3 步，共 3 步' }).click();
  await expect(onboarding.getByRole('heading')).toHaveText(/逛逛投票广场/);
  await onboarding.getByRole('button', { name: '开始使用' }).click();
  await expect(page.locator('.home-language-button')).toBeVisible();

  await page.reload();
  await expect(page.locator('.home-language-button')).toBeVisible();
  await expect(onboarding).toHaveCount(0);
});

test('skipping the guide preserves the original poll URL and persists the choice', async ({ page }) => {
  await mockStartup(page, { localization: 'en' });
  await page.goto(`/poll/${pollId}`);
  const onboarding = page.getByRole('main', { name: 'Getting started' });
  await expect(onboarding.getByRole('heading')).toHaveText(/Got a small decision/);
  await onboarding.getByRole('button', { name: 'Skip' }).click();
  await expect(onboarding).toHaveCount(0);
  await expect(page).toHaveURL(`/poll/${pollId}`);
  await page.goto('/');
  await expect(page.locator('.home-language-button')).toBeVisible();
  await expect(onboarding).toHaveCount(0);
});

test('the public web app goes straight to Home', async ({ page }) => {
  await mockStartup(page, { ios: false });
  await page.goto('/');
  await expect(page.locator('.home-language-button')).toBeVisible();
  await expect(page.locator('.ios-onboarding')).toHaveCount(0);
  expect(await page.evaluate(() => window.launchReadyCalls)).toBe(0);
});
