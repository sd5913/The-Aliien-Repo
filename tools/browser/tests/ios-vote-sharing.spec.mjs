import { test, expect } from '@playwright/test';
import { mockApp, pollId } from './fixtures.mjs';

const publicOrigin = new URL(process.env.VITE_PUBLIC_APP_ORIGIN ?? 'https://bothpls.example').origin;
const pollPath = `/poll/${pollId}`;
const copiedUrl = publicOrigin + pollPath;

async function mockSharingBridge(page, value) {
  await page.addInitScript(value => {
    window.CapacitorCustomPlatform = { name: 'ios' };
    const clipboard = window.mockPollClipboard = { value, revision: 1, reads: [], shares: [], saves: [] };
    window.Capacitor = {
      PluginHeaders: [{ name: 'PollSharing', methods: [
        ...['detectLink', 'readLink', 'share', 'saveTicket', 'removeListener'].map(name => ({ name, rtype: 'promise' })),
        { name: 'addListener', rtype: 'callback' },
      ] }],
      nativeCallback: (_plugin, _method, _options, callback) => {
        clipboard.foreground = callback;
        return Promise.resolve('foreground-listener');
      },
      nativePromise: async (_plugin, method, options) => {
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
        if (method === 'share') clipboard.shares.push(options);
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

test('iOS shares the public link and PNG through the system bridge', async ({ page }) => {
  await mockSharingBridge(page, null);
  await mockApp(page);
  await page.goto(pollPath + '/results');
  await page.getByRole('button', { name: '管理投票' }).click();
  await page.getByRole('button', { name: '分享投票' }).click();
  await page.getByRole('button', { name: '分享链接' }).click();
  await page.getByRole('button', { name: '分享票根' }).click();
  const shares = await page.evaluate(() => window.mockPollClipboard.shares);
  expect(shares).toEqual([{ url: copiedUrl }, { png: expect.stringMatching(/^iVBORw0KGgo/) }]);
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

    await expect(page.getByText('保存票根时，BothPls 需要添加照片的权限。')).toBeVisible();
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
