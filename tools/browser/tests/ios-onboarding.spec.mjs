import { expect, test } from '@playwright/test';
import { mockApp, owner, pollId } from './fixtures.mjs';

async function mockStartup(page, { ios = true, localization = 'zh-Hans' } = {}) {
  await mockApp(page, { accountId: null });
  await page.addInitScript(({ ios, localization }) => {
    const completedKey = 'mock-native-onboarding-completed';
    if (ios) window.CapacitorCustomPlatform = { name: 'ios' };
    window.bothPlsBundleLocalization = localization;
    window.bothPlsNeedsOnboarding = localStorage.getItem(completedKey) !== 'yes';
    window.Capacitor = {
      PluginHeaders: [
        { name: 'AppUtilities', methods: [{ name: 'completeOnboarding', rtype: 'promise' }] },
        { name: 'AppleSignIn', methods: [{ name: 'authorize', rtype: 'promise' }] },
      ],
      nativePromise: async (plugin, method) => {
        if (method === 'completeOnboarding') localStorage.setItem(completedKey, 'yes');
        if (plugin === 'AppleSignIn') return {
          status: 'authorized', identityToken: 'synthetic-apple-token', nonce: 'ab'.repeat(32),
        };
      },
    };
  }, { ios, localization });
}

test('first iOS visit opens registration after the guide and later launches open Home', async ({ page }) => {
  await mockStartup(page);
  await page.route('https://*.supabase.co/auth/v1/token?grant_type=id_token', route => {
    const claims = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, sub: owner })).toString('base64url');
    return route.fulfill({ json: {
      access_token: `eyJhbGciOiJIUzI1NiJ9.${claims}.synthetic`,
      refresh_token: 'synthetic-refresh-token', token_type: 'bearer', expires_in: 3600,
      user: { id: owner, email: 'apple@example.invalid', user_metadata: {}, app_metadata: {} },
    } });
  });
  await page.goto('/');
  const onboarding = page.getByRole('main', { name: '首次使用引导' });
  await expect(onboarding.getByRole('heading')).toHaveText(/今天的小决定/);
  await expect(onboarding.locator('.ios-onboarding-brand strong')).toHaveCSS('font-style', 'italic');

  await onboarding.getByRole('button', { name: '下一步' }).click();
  await expect(onboarding.getByRole('heading')).toHaveText(/朋友拿不定主意/);
  await onboarding.getByRole('button', { name: '第 1 步，共 3 步' }).click();
  await expect(onboarding.getByRole('heading')).toHaveText(/今天的小决定/);
  await onboarding.getByRole('button', { name: '第 3 步，共 3 步' }).click();
  await expect(onboarding.getByRole('heading')).toHaveText(/逛逛投票广场/);
  await onboarding.getByRole('button', { name: '开始使用' }).click();
  await expect(page).toHaveURL(/\/auth\?mode=register$/);
  await expect(page.getByRole('heading', { name: '加入 BothPls' })).toBeVisible();
  await page.getByRole('button', { name: '通过 Apple 登录' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.home-language-button')).toBeVisible();

  await page.reload();
  await expect(page.locator('.home-language-button')).toBeVisible();
  await expect(onboarding).toHaveCount(0);
});

test('skipping opens registration with the original poll as the return destination', async ({ page }) => {
  await mockStartup(page, { localization: 'en' });
  await page.goto(`/poll/${pollId}`);
  const onboarding = page.getByRole('main', { name: 'Getting started' });
  await expect(onboarding.getByRole('heading')).toHaveText(/Got a small decision/);
  await onboarding.getByRole('button', { name: 'Skip' }).click();
  await expect(onboarding).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Join BothPls' })).toBeVisible();
  const registration = new URL(page.url());
  expect(registration.pathname).toBe('/auth');
  expect(registration.searchParams.get('mode')).toBe('register');
  expect(registration.searchParams.get('returnTo')).toBe(`/poll/${pollId}`);
  await page.goto('/');
  await expect(page.locator('.home-language-button')).toBeVisible();
  await expect(onboarding).toHaveCount(0);
});

test('the public web app goes straight to Home', async ({ page }) => {
  await mockStartup(page, { ios: false });
  await page.goto('/');
  await expect(page.locator('.home-language-button')).toBeVisible();
  await expect(page.locator('.ios-onboarding')).toHaveCount(0);
});
