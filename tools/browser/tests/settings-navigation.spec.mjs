import { test, expect } from '@playwright/test';
import { mockApp } from './fixtures.mjs';

test('the usage guide is the first About item and returns to settings', async ({ page }) => {
  await mockApp(page, { accountId: null });
  await page.goto('/settings/preferences');
  const about = page.getByRole('region', { name: '关于', exact: true });
  await expect(about.locator('.settings-row-label')).toHaveText(['使用说明', '问题反馈', '当前版本', '更新日志']);
  const guide = about.getByRole('link', { name: '使用说明', exact: true });
  await expect(guide.locator('.settings-chevron .app-icon')).toBeVisible();
  await expect(about.getByRole('link', { name: '问题反馈', exact: true }).locator('.settings-chevron .app-icon')).toBeVisible();
  await guide.click();
  await expect(page).toHaveURL(/\/settings\/guide$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: '使用说明', exact: true })).toBeVisible();
  await expect(page.getByText('有待更新', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: '返回' }).click();
  await expect(page).toHaveURL(/\/settings\/preferences$/);
});

test('profile editor opened from the settings page returns to the settings page', async ({ page }) => {
  await mockApp(page);
  await page.goto('/settings/preferences');
  const profile = page.getByRole('button', { name: '个人资料', exact: true });
  await expect(profile.locator('.settings-chevron .app-icon')).toBeVisible();
  await profile.click();
  await expect(page).toHaveURL(/\/edit-profile(\?.*)?$/);
  await page.getByRole('link', { name: '返回' }).click();
  await expect(page).toHaveURL(/\/settings\/preferences$/);
});

test('profile editor opened from the profile page returns to the profile page', async ({ page }) => {
  await mockApp(page);
  await page.goto('/settings');
  await page.locator('.profile-summary-editable').click();
  await expect(page).toHaveURL(/\/edit-profile(\?.*)?$/);
  await page.getByRole('link', { name: '返回' }).click();
  await expect(page).toHaveURL(/\/settings$/);
});

test('saving the profile returns to the page the editor was opened from', async ({ page }) => {
  await mockApp(page);
  await page.goto('/settings/preferences');
  await page.getByText('个人资料', { exact: true }).click();
  await expect(page.getByLabel('昵称')).toHaveValue('测试账号');
  await page.getByLabel('昵称').fill('改过的昵称');
  await page.getByRole('button', { name: '保存个人资料' }).click();
  await expect(page).toHaveURL(/\/settings\/preferences$/);
});
