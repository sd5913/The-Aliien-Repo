import { test, expect } from '@playwright/test';
import { mockApp } from './fixtures.mjs';

test('the usage guide is the first About item and returns to settings', async ({ page }) => {
  await mockApp(page, { accountId: null });
  await page.goto('/settings/preferences');
  const about = page.getByRole('region', { name: '关于', exact: true });
  await expect(about.locator('.settings-row-label')).toHaveText(['使用说明', '当前版本', '更新日志']);
  const guide = about.getByRole('link', { name: '使用说明', exact: true });
  await expect(guide.locator('.settings-chevron .app-icon')).toBeVisible();
  await guide.click();
  await expect(page).toHaveURL(/\/settings\/guide$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: '使用说明', exact: true })).toBeVisible();
  const guideTrack = page.locator('.ios-onboarding-slides');
  await expect(guideTrack.getByRole('heading')).toHaveText(/今天的小决定/);
  const swipe = (fromX, toX, fromY = 200, toY = 200) => guideTrack.evaluate((track, coordinates) => {
    const [x1, x2, y1, y2] = coordinates;
    const start = new Touch({ identifier: 1, target: track, clientX: x1, clientY: y1 });
    const end = new Touch({ identifier: 1, target: track, clientX: x2, clientY: y2 });
    track.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [start], changedTouches: [start] }));
    track.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches: [end] }));
  }, [fromX, toX, fromY, toY]);
  await swipe(270, 225, 150, 300);
  await expect(guideTrack.getByRole('heading')).toHaveText(/今天的小决定/);
  await swipe(285, 75);
  await expect(guideTrack.getByRole('heading')).toHaveText(/朋友拿不定主意/);
  await page.getByRole('button', { name: '下一步' }).click();
  await expect(guideTrack.getByRole('heading')).toHaveText(/逛逛投票广场/);
  await swipe(75, 285);
  await expect(guideTrack.getByRole('heading')).toHaveText(/朋友拿不定主意/);
  await expect(page.getByRole('button', { name: '跳过' })).toHaveCount(0);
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

test('the profile editor uses the intended spacing and returns to settings after saving', async ({ page }, testInfo) => {
  await mockApp(page);
  await page.goto('/settings/preferences');
  await page.getByText('个人资料', { exact: true }).click();
  const form = page.locator('.profile-form');
  const nickname = form.getByLabel('昵称');
  const bio = form.getByLabel('简介');
  await expect(nickname).toHaveValue('测试账号');
  await expect(bio).toBeVisible();
  const fontSizes = (elements, pseudo) => elements.map(element => getComputedStyle(element, pseudo).fontSize);
  await expect(form.locator('.field-label')).toHaveCount(3);
  expect(await form.locator('.field-label').evaluateAll(fontSizes)).toEqual(['14px', '14px', '14px']);
  expect(await form.locator('.optional').evaluateAll(fontSizes)).toEqual(['11px', '11px']);
  expect(await form.locator('.text-input').evaluateAll(fontSizes)).toEqual(['12px', '12px']);
  expect(await form.locator('.text-input').evaluateAll(fontSizes, '::placeholder')).toEqual(['12px', '12px']);
  const avatar = await form.locator('.avatar-picker-row').boundingBox();
  const nicknameLabel = await form.locator('label[for="edit-profile-nickname"]').boundingBox();
  const nicknameInput = await nickname.boundingBox();
  const bioLabel = await form.locator('label[for="edit-profile-bio"]').boundingBox();
  expect(nicknameLabel.y - (avatar.y + avatar.height)).toBeGreaterThanOrEqual(8);
  expect(bioLabel.y - (nicknameInput.y + nicknameInput.height)).toBeGreaterThanOrEqual(8);
  await page.screenshot({ path: testInfo.outputPath('edit-profile.png') });
  await nickname.fill('改过的昵称');
  await page.getByRole('button', { name: '保存个人资料' }).click();
  await expect(page).toHaveURL(/\/settings\/preferences$/);
});
