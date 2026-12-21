import { expect, test } from '@playwright/test';
import { mockApp } from './fixtures.mjs';

const storageKey = 'bothpls:locale';
const saved = page => page.evaluate(key => localStorage.getItem(key), storageKey);
const homePicker = page => page.locator('.home-language-button');
const settingsPicker = page => page.locator('.settings-language-trigger');

async function launch(page, { localization = 'ko', preference, ios = true } = {}) {
  await mockApp(page, { accountId: null });
  await page.addInitScript(({ localization, preference, ios, storageKey }) => {
    if (!sessionStorage.getItem('initialized')) {
      if (preference) localStorage.setItem(storageKey, preference);
      sessionStorage.setItem('initialized', '1');
    }
    if (ios) window.CapacitorCustomPlatform = { name: 'ios' };
    window.bothPlsBundleLocalization = sessionStorage.getItem('nextLocalization') ?? localization;

    // Record the language of the first populated React root, including route loading UI.
    new MutationObserver((_, observer) => {
      if (document.querySelector('#root')?.textContent) {
        window.firstContentLanguage = document.documentElement.lang;
        observer.disconnect();
      }
    }).observe(document, { subtree: true, childList: true, characterData: true });
  }, { localization, preference, ios, storageKey });
  await page.goto('/');
}

for (const [native, locale] of [['en', 'en-US'], ['zh-Hans', 'zh-CN'], ['ko', 'ko-KR'], ['fr', 'en-US']]) {
  test(`fresh iOS launch with bundle localization ${native} renders ${locale} immediately`, async ({ page }) => {
    await launch(page, { localization: native });
    await expect(homePicker(page)).toBeVisible();
    expect(await page.evaluate(() => window.firstContentLanguage)).toBe(locale);
    expect(await saved(page)).toBeNull();
  });
}

test('Home can pin the current iPhone language and Settings can resume following', async ({ page }) => {
  await launch(page);
  await homePicker(page).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'iPhone 언어 따르기' })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: '한국어' }).click();
  expect(await saved(page)).toBe('ko-KR');

  await page.evaluate(() => sessionStorage.setItem('nextLocalization', 'en'));
  await page.goto('/settings/preferences');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko-KR');
  await settingsPicker(page).click();
  const options = page.getByRole('group', { name: '언어' });
  await expect(options.getByRole('button', { name: '한국어' })).toHaveAttribute('aria-pressed', 'true');
  await options.getByRole('button', { name: 'iPhone 언어 따르기' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
  expect(await saved(page)).toBeNull();
  await page.evaluate(() => sessionStorage.setItem('nextLocalization', 'zh-Hans'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  expect(await saved(page)).toBeNull();
});

for (const [preference, locale, follow] of [
  ['zh-CN', 'zh-CN', '跟随 iPhone 语言'], ['en', 'en-US', 'Follow iPhone language'],
]) {
  test(`legacy ${preference} remains selected until reset on Home`, async ({ page }) => {
    await launch(page, { preference });
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await homePicker(page).click();
    const reset = page.getByRole('dialog').getByRole('button', { name: follow });
    await expect(reset).toHaveAttribute('aria-pressed', 'false');
    await reset.click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ko-KR');
    expect(await saved(page)).toBeNull();
  });
}

test('web follows browser preferences until a language is selected', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "languages", { value: ["fr", "zh-CN"] }));
  await launch(page, { ios: false });
  await homePicker(page).click();
  const choices = page.getByRole('dialog').locator('.language-options');
  await expect(choices.getByRole('button')).toHaveCount(4);
  await expect(choices.getByRole('button', { pressed: true })).toHaveAccessibleName('跟随浏览器语言');
  await expect(choices.getByRole('button', { pressed: false })).toHaveText(['中文（简体）', 'English', '한국어']);
  expect(await saved(page)).toBeNull();
  await page.getByRole('dialog').getByRole('button', { name: 'English' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
  expect(await saved(page)).toBe('en-US');
});
