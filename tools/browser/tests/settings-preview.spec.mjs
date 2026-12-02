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
});

test('the iOS settings preview keeps its language and back navigation working', async ({ page }, testInfo) => {
  await mockApp(page);
  await page.addInitScript(() => {
    window.CapacitorCustomPlatform = { name: 'ios' };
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
  await expect(page.locator('.app-shell .app-icon')).toHaveCount(6);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: testInfo.outputPath('settings-preview.png') });
  await log.click();
  await expect(log).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('combobox').selectOption('en-US');
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/settings$/);
});
