import { test, expect } from '@playwright/test';
import { mockApp } from './fixtures.mjs';

async function avatarImage(page) {
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 200;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ff0000';
    context.fillRect(0, 0, 200, 200);
    context.fillStyle = '#0000ff';
    context.fillRect(200, 0, 200, 200);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return { name: 'avatar.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') };
}

test('personal page and profile editor show the same account profile', async ({ page }) => {
  await mockApp(page);
  await page.goto('/settings');
  await expect(page.getByText('测试账号', { exact: true })).toBeVisible();
  await page.goto('/edit-profile');
  await expect(page.getByLabel('昵称')).toHaveValue('测试账号');
});

test('profile saves even when the profiles table is not deployed', async ({ page }) => {
  const state = await mockApp(page);
  await page.goto('/edit-profile');
  await expect(page.getByLabel('昵称')).toHaveValue('测试账号');
  await page.getByLabel('昵称').fill('更新的昵称');
  await page.getByLabel('简介').fill('更新的简介');
  await page.getByRole('button', { name: '保存个人资料' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByText('更新的昵称', { exact: true })).toBeVisible();
  await expect(page.locator('.settings-feedback')).toHaveCount(0);
  expect(state.profileWrites.length).toBeGreaterThan(0);
  await page.locator('.profile-edit-entry').click();
  await expect(page.getByLabel('昵称')).toHaveValue('更新的昵称');
  await expect(page.getByLabel('简介')).toHaveValue('更新的简介');
});

test('uploaded avatar renders as an image on the personal page', async ({ page }) => {
  await mockApp(page, { avatar: 'https://cdn.example.com/avatar.png' });
  await page.goto('/settings');
  await expect(page.locator('.profile-avatar-image')).toHaveAttribute('src', 'https://cdn.example.com/avatar.png');
});

test('the profile displays the saved avatar crop at a square aspect ratio', async ({ page }) => {
  const state = await mockApp(page);
  let uploaded;
  await page.route('**/storage/v1/object/poll-images/**', async (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      const headers = { 'content-type': request.headers()['content-type'] };
      const form = await new Response(request.postDataBuffer(), { headers }).formData();
      const image = [...form.values()].find((value) => value instanceof Blob);
      uploaded = Buffer.from(await image.arrayBuffer());
    }
    await route.fallback();
  });
  await page.route('**/storage/v1/object/public/poll-images/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: uploaded }));
  await page.goto('/edit-profile');
  const file = await avatarImage(page);
  const avatarButton = page.getByRole('button', { name: '更换头像' });
  await expect(avatarButton).toBeVisible();
  await expect(page.getByText('选择头像', { exact: true })).toHaveCount(0);
  const chooserPromise = page.waitForEvent('filechooser');
  await avatarButton.click();
  const chooser = await chooserPromise;
  await chooser.setFiles(file);
  const dialog = page.getByRole('dialog', { name: '裁剪头像' });
  const preview = dialog.getByLabel('头像裁剪预览');
  const apply = dialog.getByRole('button', { name: '使用此头像' });
  await expect(apply).toBeEnabled();
  const previewPixels = () => preview.evaluate((canvas) => Array.from(canvas.getContext('2d').getImageData(64, 256, 1, 1).data));
  await expect.poll(previewPixels).toEqual([255, 0, 0, 255]);
  const zoom = dialog.getByRole('slider', { name: '缩放' });
  await zoom.press('End');
  await expect(zoom).toHaveValue('4');
  await zoom.press('Home');
  const bounds = await preview.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * .93, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width * .07, bounds.y + bounds.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(previewPixels).toEqual([0, 0, 255, 255]);
  expect(state.calls.filter(({ name }) => name === 'image_upload')).toHaveLength(0);
  await apply.click();
  const editAvatar = page.locator('.avatar-edit-button img.profile-avatar');
  await expect(editAvatar).toHaveAttribute('src', /\/poll-images\//);
  const savedUrl = await editAvatar.getAttribute('src');
  const savedImage = await page.evaluate(async (image) => {
    const bytes = Uint8Array.from(atob(image), (character) => character.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    return { width: canvas.width, height: canvas.height, pixel: Array.from(context.getImageData(64, 256, 1, 1).data) };
  }, uploaded.toString('base64'));
  expect(savedImage).toEqual({ width: 512, height: 512, pixel: [0, 0, 255, 255] });
  await page.getByRole('button', { name: '保存个人资料' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  const avatarPreviewButton = page.getByRole('button', { name: '预览头像' });
  await expect(avatarPreviewButton).toHaveCSS('border-radius', '50%');
  await expect(avatarPreviewButton).toHaveCSS('border-top-width', '2px');
  const profileAvatar = page.locator('.profile-avatar-image');
  await expect(profileAvatar).toHaveAttribute('src', savedUrl);
  await expect.poll(() => profileAvatar.evaluate((image) => image.naturalWidth)).toBe(512);
  const thumbnail = await profileAvatar.boundingBox();
  expect(thumbnail.width).toBeCloseTo(thumbnail.height, 1);

  await page.setViewportSize({ width: 240, height: 600 });
  await avatarPreviewButton.click();
  const enlargedAvatar = page.getByRole('dialog', { name: '预览头像' }).getByRole('img');
  await expect(enlargedAvatar).toHaveAttribute('src', savedUrl);
  const enlarged = await enlargedAvatar.boundingBox();
  expect(enlarged.width).toBeCloseTo(enlarged.height, 1);
});

test('canceling an avatar crop keeps the current avatar and allows selecting the same file again', async ({ page }) => {
  const previous = 'https://cdn.example.com/avatar.png';
  const state = await mockApp(page, { avatar: previous });
  await page.goto('/edit-profile');
  const file = await avatarImage(page);
  const input = page.locator('#edit-profile-avatar');
  const dialog = page.getByRole('dialog', { name: '裁剪头像' });
  const apply = dialog.getByRole('button', { name: '使用此头像' });
  for (const dismiss of ['button', 'keyboard']) {
    await input.setInputFiles(file);
    await expect(apply).toBeEnabled();
    if (dismiss === 'button') await dialog.getByRole('button', { name: '取消' }).click();
    else await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.avatar-edit-button img.profile-avatar')).toHaveAttribute('src', previous);
    await expect(page.getByRole('button', { name: '更换头像' })).toBeFocused();
  }
  expect(state.calls.filter(({ name }) => name === 'image_upload')).toHaveLength(0);
});
