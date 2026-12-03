import { devices, expect, test } from '@playwright/test';
import { join } from 'node:path';
import { mockApp } from './fixtures.mjs';

test.use({ ...devices['iPhone 15 Pro'], defaultBrowserType: 'chromium' });

for (const [nativeLanguage, locale, headline] of [
  ['zh-Hans', 'zh-CN', '一个人难选？'],
  ['en', 'en-US', "Can't decide?"],
  ['ko', 'ko-KR', '혼자 고르기 어렵나요?'],
]) {
  test('First welcome screen in ' + locale, async ({ page }) => {
    const data = await mockApp(page, { accountId: null });
    data.polls = [];
    await page.addInitScript((language) => {
      window.CapacitorCustomPlatform = { name: 'ios' };
      window.bothPlsBundleLocalization = language;
      const observer = new MutationObserver(() => {
        if (document.querySelector('#root')?.textContent) {
          window.firstContentLanguage = document.documentElement.lang;
          observer.disconnect();
        }
      });
      observer.observe(document, { subtree: true, childList: true, characterData: true });
    }, nativeLanguage);
    await page.goto('/');
    await expect(page.locator('.home-welcome h1')).toContainText(headline);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    expect(await page.evaluate(() => window.firstContentLanguage)).toBe(locale);
    expect(await page.evaluate(() => localStorage.getItem('bothpls:locale'))).toBeNull();
    await page.evaluate(() => document.fonts.ready);
    const path = join(process.env.PR88_PREVIEW_OUTPUT, 'browser-onboarding-' + nativeLanguage);
    await page.screenshot({ path: path + '.png', animations: 'disabled' });
    await page.screenshot({ path: path + '.jpg', type: 'jpeg', quality: 74, scale: 'css', animations: 'disabled' });
  });
}
