import { test, expect } from '@playwright/test';
import { mockApp } from './fixtures.mjs';

test.use({ viewport: { width: 390, height: 1015 }, deviceScaleFactor: 2, locale: 'zh-CN',
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' });

test('mobile web settings omit the iOS permission, notification and feedback entries', async ({ page }, testInfo) => {
  await mockApp(page);
  await page.goto('/settings/preferences');

  const general = page.getByRole('region', { name: '通用', exact: true });
  const about = page.getByRole('region', { name: '关于', exact: true });
  await expect(general.locator('.settings-row-label')).toHaveText(['语言']);
  await expect(about.locator('.settings-row-label')).toHaveText(['使用说明', '当前版本', '更新日志']);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: testInfo.outputPath('settings-web.png'), fullPage: true });

  const trigger = general.getByRole('button', { name: '语言 · 中文（简体）' });
  const chevron = trigger.locator('.app-icon');
  const options = general.getByRole('group', { name: '语言', exact: true });
  await expect(trigger).toHaveCSS('border-top-width', '0px');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  const collapsedChevron = await chevron.evaluate(icon => getComputedStyle(icon).maskImage);
  expect(collapsedChevron).not.toBe('none');
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(chevron).not.toHaveCSS('mask-image', collapsedChevron);
  await expect(options.getByRole('button')).toHaveText(['跟随浏览器语言', '中文（简体）', 'English', '한국어']);
  await expect(options.getByRole('button', { name: '跟随浏览器语言' })).toHaveAttribute('aria-pressed', 'true');
  const markerCenters = await options.locator('.settings-language-indicator').evaluateAll(markers =>
    markers.map(marker => getComputedStyle(marker, '::after').content));
  expect(markerCenters).toEqual(['""', 'none', 'none', 'none']);
  await page.screenshot({ path: testInfo.outputPath('settings-language-open.png'), fullPage: true });

  await options.getByRole('button', { name: 'English' }).focus();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(chevron).toHaveCSS('mask-image', collapsedChevron);
  await trigger.press('Enter');
  await expect(options).toBeVisible();
  await page.getByRole('heading', { name: '设置', exact: true }).click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
});

test('the iOS settings preview keeps its language and back navigation working', async ({ page }, testInfo) => {
  await mockApp(page);
  await page.addInitScript(() => {
    window.CapacitorCustomPlatform = { name: 'ios' };
    window.bothPlsBundleLocalization = 'zh-Hans';
    window.Capacitor = {
      PluginHeaders: [{ name: 'AppUtilities', methods: [{ name: 'getVersion', rtype: 'promise' }] }],
      nativePromise: async () => ({ version: '1.0', build: '2.20.1' }),
    };
  });
  await page.goto('/settings/preferences');
  await expect(page.getByRole('button', { name: '权限管理' })).toBeVisible();
  await expect(page.getByRole('switch', { name: '通知管理' })).toBeChecked();
  const about = page.getByRole('region', { name: '关于', exact: true });
  await expect(about.locator('.settings-row-label')).toHaveText(['使用说明', '问题反馈', '当前版本', '更新日志']);
  await expect(about.getByRole('link', { name: '问题反馈' }).locator('.settings-chevron .app-icon')).toBeVisible();
  await expect(page.getByText('1.0 (2.20.1)')).toBeVisible();
  await expect(page.getByText('退出登录')).toBeInViewport();
  const log = page.getByRole('button', { name: '更新日志' });
  await expect(log).toBeVisible();
  await expect(page.getByRole('link', { name: '账号与安全' }).locator('.app-icon')).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: testInfo.outputPath('settings-preview.png') });
  await log.click();
  await expect(log).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: '语言 · 中文（简体）' }).click();
  await page.getByRole('group', { name: '语言', exact: true }).getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Language · English' })).toHaveAttribute('aria-expanded', 'false');
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/settings$/);
});
