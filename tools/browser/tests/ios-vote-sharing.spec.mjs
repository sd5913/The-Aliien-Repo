import { test, expect } from '@playwright/test';
import { mockApp, pollId } from './fixtures.mjs';

const publicOrigin = new URL(process.env.VITE_PUBLIC_APP_ORIGIN ?? 'https://bothpls.example').origin;
const pollPath = `/poll/${pollId}`;
const copiedUrl = publicOrigin + pollPath;

async function mockSharingBridge(page, value) {
  await page.addInitScript(value => {
    window.CapacitorCustomPlatform = { name: 'ios' };
    const clipboard = window.mockPollClipboard = { value, revision: 1, reads: [], copies: [], saves: [] };
    const app = window.mockAppUtilities = { settingsOpens: 0, deadlineCalls: [] };
    window.Capacitor = {
      PluginHeaders: [{ name: 'PollSharing', methods: [
        ...['detectLink', 'readLink', 'copyLink', 'saveTicket', 'removeListener'].map(name => ({ name, rtype: 'promise' })),
        { name: 'addListener', rtype: 'callback' },
      ] }, { name: 'AppUtilities', methods: ['openSettings', 'getVersion', 'pickDeadline']
        .map(name => ({ name, rtype: 'promise' })) }],
      nativeCallback: (_plugin, _method, _options, callback) => {
        clipboard.foreground = callback;
        return Promise.resolve('foreground-listener');
      },
      nativePromise: async (plugin, method, options) => {
        if (plugin === 'AppUtilities') {
          if (method === 'openSettings') { app.settingsOpens++; return; }
          if (method === 'getVersion') return { version: '1.0', build: '2.20.1' };
          if (method === 'pickDeadline') {
            app.deadlineCalls.push(options);
            return { value: app.pickedDeadline };
          }
        }
        if (method === 'detectLink') return { hasLink: !!clipboard.value, revision: clipboard.revision };
        if (method === 'readLink') {
          clipboard.reads.push(options.revision);
          if (options.revision !== clipboard.revision) return { changed: true };
          return new Promise(resolve => {
            clipboard.respond = allowed => {
              if (options.revision !== clipboard.revision) resolve({ changed: true });
              else resolve(allowed ? { value: clipboard.value } : {});
            };
          });
        }
        if (method === 'copyLink') {
          clipboard.copies.push(options.url);
          clipboard.value = options.url;
          clipboard.revision++;
        }
        if (method === 'saveTicket') {
          clipboard.saves.push(options);
          return new Promise((resolve, reject) => {
            clipboard.finishSave = status => {
              if (status === 'failed') reject(new Error('Photos write failed'));
              else resolve({ status });
            };
          });
        }
      },
    };
  }, value);
}

test('the native paste response controls whether the app opens a link', async ({ page }) => {
  await mockSharingBridge(page, copiedUrl);
  await mockApp(page, { accountId: null });
  await page.goto('/');
  const reads = () => page.evaluate(() => window.mockPollClipboard.reads);
  await expect.poll(reads).toEqual([1]);
  await expect(page.getByRole('button', { name: '读取并打开' })).toHaveCount(0);
  await expect(page).toHaveURL('/');
  await page.evaluate(() => {
    window.mockPollClipboard.respond(false);
    window.mockPollClipboard.foreground();
  });
  await expect(page).toHaveURL('/');

  await page.evaluate(url => {
    window.mockPollClipboard.value = url + '?returnTo=//untrusted.invalid#fragment';
    window.mockPollClipboard.revision++;
    window.mockPollClipboard.foreground();
  }, copiedUrl);
  await expect.poll(reads).toEqual([1, 2]);
  await expect(page).toHaveURL('/');
  await page.evaluate(() => window.mockPollClipboard.respond(true));
  await expect(page).toHaveURL(url => url.pathname === pollPath && !url.hash && !url.search);
  expect(await reads()).toEqual([1, 2]);
});

test('iOS settings opens the app permission page and shows the installed build number', async ({ page }) => {
  await mockSharingBridge(page, null);
  await mockApp(page);
  await page.goto('/settings/preferences');
  await expect(page.locator('.settings-version')).toHaveText('1.0 (2.20.1)');
  await page.getByRole('button', { name: '权限管理' }).click();
  await expect.poll(() => page.evaluate(() => window.mockAppUtilities.settingsOpens)).toBe(1);
  await page.getByRole('button', { name: '更新日志' }).click();
  await expect(page.getByText('新增系统权限入口', { exact: false })).toBeVisible();
});

test('iOS sends the deadline to the native picker and restores its selection after reload', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-02T16:30:00Z'));
  await mockSharingBridge(page, null);
  await mockApp(page);
  const picked = Date.parse('2026-12-04T19:05:00Z');
  await page.goto('/create');
  await page.evaluate(value => { window.mockAppUtilities.pickedDeadline = value; }, picked);
  await page.getByRole('button', { name: '截止时间 暂不设置' }).click();
  await expect(page.getByRole('button', { name: '暂不设置', exact: true })).toBeVisible();
  await page.reload();
  await page.locator('.deadline-trigger').click();
  await expect.poll(() => page.evaluate(() => window.mockAppUtilities.deadlineCalls)).toEqual([
    expect.objectContaining({ value: picked, title: '截止时间', dateLabel: '日期', timeLabel: '时间' }),
  ]);
  await expect(page.getByRole('button', { name: '暂不设置', exact: true })).toBeVisible();
});

test('outside URLs leave the current page open', async ({ page }) => {
  await mockSharingBridge(page, 'https://untrusted.invalid' + pollPath);
  await mockApp(page, { accountId: null });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => window.mockPollClipboard.reads)).toEqual([1]);
  await page.evaluate(() => window.mockPollClipboard.respond(true));
  await expect(page.getByText('无法读取有效的 BothPls 投票链接。')).toBeVisible();
  await expect(page).toHaveURL('/');
});

test('a clipboard change during the permission prompt requires a fresh read', async ({ page }) => {
  await mockSharingBridge(page, copiedUrl);
  await mockApp(page, { accountId: null });
  await page.goto('/');
  const reads = () => page.evaluate(() => window.mockPollClipboard.reads);
  await expect.poll(reads).toEqual([1]);
  await page.evaluate(() => {
    window.mockPollClipboard.revision++;
    window.mockPollClipboard.respond(true);
  });
  await expect.poll(reads).toEqual([1, 2]);
  await expect(page).toHaveURL('/');
  await page.evaluate(() => window.mockPollClipboard.respond(true));
  await expect(page).toHaveURL(url => url.pathname === pollPath);
});

test('iOS automatically copies a pasteable public link and offers only Save to Photos', async ({ page }) => {
  await mockSharingBridge(page, null);
  await mockApp(page);
  await page.goto(pollPath + '/results');
  await page.getByRole('button', { name: '管理投票' }).click();
  await page.getByRole('button', { name: '分享投票' }).click();
  const dialog = page.getByRole('dialog', { name: '把选择分享出去' });
  await expect(dialog.getByText('链接已复制')).toBeVisible();
  await expect(dialog.locator('.share-dialog-actions button')).toHaveText(['保存到相册']);
  await expect(dialog.locator('.share-dialog-note')).toHaveCount(0);
  expect(await page.evaluate(() => window.mockPollClipboard.value)).toBe(copiedUrl);
  expect(await page.evaluate(() => window.mockPollClipboard.copies)).toEqual([copiedUrl]);
  expect(await page.evaluate(() => window.mockPollClipboard.saves)).toEqual([]);
  expect(await page.evaluate(() => window.mockPollClipboard.reads)).toEqual([]);
  expect(await page.evaluate(() => window.shareClipboardWrites)).toEqual([]);
});

for (const [status, message] of [
  ['saved', '票根已保存到相册。'],
  ['denied', '请在 iPhone 设置中允许 BothPls 添加照片，再试一次。'],
  ['failed', '无法保存票根到相册，请重试。'],
]) {
  test(`iOS reports the Photos result when the save is ${status}`, async ({ page }) => {
    await mockSharingBridge(page, null);
    await mockApp(page);
    await page.goto(pollPath + '/results');
    await page.getByRole('button', { name: '管理投票' }).click();
    await page.getByRole('button', { name: '分享投票' }).click();

    await expect(page.locator('.share-dialog-note')).toHaveCount(0);
    const preview = page.locator('.share-ticket-preview');
    await expect(preview.locator('img')).toHaveCSS('pointer-events', 'none');
    const contextMenuBlocked = await preview.evaluate(element => !element.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
    ));
    expect(contextMenuBlocked).toBe(true);
    const saves = () => page.evaluate(() => window.mockPollClipboard.saves);
    expect(await saves()).toEqual([]);

    const save = page.getByRole('button', { name: '保存到相册' });
    await save.click();
    await expect.poll(saves).toEqual([{ png: expect.stringMatching(/^iVBORw0KGgo/) }]);
    await expect(save).toBeDisabled();
    await expect(page.getByText('票根已保存到相册。')).toHaveCount(0);
    await page.evaluate(status => window.mockPollClipboard.finishSave(status), status);
    await expect(page.getByText(message)).toBeVisible();
    await expect(save).toBeEnabled();
  });
}
