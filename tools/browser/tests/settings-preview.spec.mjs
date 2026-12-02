import { test, expect } from '@playwright/test';
import { mockApp } from './fixtures.mjs';

test.use({ viewport: { width: 390, height: 1015 }, deviceScaleFactor: 2, locale: 'zh-CN',
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' });

test('mobile web settings show permission and notification controls without the native bridge', async ({ page }, testInfo) => {
  await mockApp(page);
  await page.addInitScript(() => { Object.defineProperty(window, 'Notification', { value: undefined }); });
  await page.goto('/settings/preferences');

  const general = page.locator('.settings-group').filter({ has: page.getByRole('combobox') });
  await expect(general.locator('.settings-row-label')).toHaveText(['语言', '权限管理', '通知管理']);
  const notifications = general.getByRole('switch', { name: '通知管理' });
  await expect(notifications).toBeChecked();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: testInfo.outputPath('settings-web.png'), fullPage: true });

  await general.getByRole('button', { name: '权限管理' }).click();
  const permissions = page.getByRole('dialog', { name: '权限管理' });
  await expect(permissions.getByText(/浏览器的「网站设置」或「网站权限」/)).toBeVisible();
  await permissions.getByRole('button', { name: '关闭' }).click();
  await expect(permissions).toBeHidden();

  await notifications.click();
  await expect(notifications).not.toBeChecked();
  await page.reload();
  await expect(notifications).not.toBeChecked();
  await notifications.click();
  await expect(notifications).toBeChecked();
  await expect(page.getByRole('status')).toHaveText('当前浏览方式不支持网站通知。');
});

test('web notifications request available browser permission only when switched on', async ({ page }) => {
  await mockApp(page);
  await page.addInitScript(() => {
    window.notificationRequests = 0;
    Object.defineProperty(window, 'Notification', { value: {
      requestPermission: async () => {
        window.notificationRequests += 1;
        return 'denied';
      },
    } });
  });
  await page.goto('/settings/preferences');
  const notifications = page.getByRole('switch', { name: '通知管理' });
  await expect(notifications).toBeChecked();
  await notifications.click();
  await expect(notifications).not.toBeChecked();
  expect(await page.evaluate(() => window.notificationRequests)).toBe(0);
  await notifications.click();
  await expect(notifications).toBeChecked();
  await expect(page.getByRole('status')).toHaveText('浏览器尚未允许通知，可在网站权限中调整。');
  expect(await page.evaluate(() => window.notificationRequests)).toBe(1);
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
  await expect(page.getByText('权限管理')).toBeVisible();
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
