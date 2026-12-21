import { test, expect } from '@playwright/test';
import { mockApp, pollId } from './fixtures.mjs';

test('ending requires confirmation and cancel never calls the API', async ({ page }) => {
  const state = await mockApp(page);
  await page.goto(`/poll/${pollId}/results`);
  await page.getByRole('button', { name: '管理投票', exact: true }).click();
  await page.getByRole('button', { name: '结束投票', exact: true }).click();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  expect(state.calls.filter((call) => call.name === 'close_poll')).toHaveLength(0);
  await page.getByRole('button', { name: '结束投票', exact: true }).click();
  await page.getByRole('button', { name: '确认结束', exact: true }).click();
  await expect(page.getByText('投票已结束，不能提交或修改选择', { exact: false })).toBeVisible();
  expect(state.calls.filter((call) => call.name === 'close_poll')).toHaveLength(1);
});

test('legacy copy URLs open a blank creation form with public visibility', async ({ page }) => {
  const state = await mockApp(page);
  await page.goto('/create?copy=' + pollId);
  await expect(page.locator('#poll-title')).toHaveValue('');
  await expect(page.locator('.poll-visibility-choice input')).toBeChecked();
  await expect(page.locator('.create-submit-footer button')).toBeDisabled();
  expect(state.calls.some(call => call.name === 'publish_draft')).toBe(false);
});

test('foreign account never receives the owner menu', async ({ page }) => {
  await mockApp(page, { accountId: '10000000-0000-4000-8000-000000000002' });
  await page.goto(`/poll/${pollId}/results`);
  await expect(page.getByRole('heading', { name: '浏览器测试投票' })).toBeVisible();
  await expect(page.getByRole('button', { name: '管理投票', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '分享结果' })).toHaveCount(0);
});

test('the owner copies the results link from the management menu', async ({ page }) => {
  const state = await mockApp(page);
  state.polls[0].poll_options[0].image_url = 'https://example.invalid/cat.png';
  await page.goto(`/poll/${pollId}/results?returnTo=%2Fsettings`);
  await expect(page.locator('.result-option-row').first().locator('img.result-option-image')).toHaveAttribute('src', 'https://example.invalid/cat.png');
  await expect(page.locator('.result-option-row').nth(1).locator('.result-color')).toBeVisible();
  await expect(page.getByRole('button', { name: '分享结果', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '管理投票', exact: true }).click();
  const menu = page.getByRole('dialog', { name: '管理投票', exact: true });
  await expect(menu.locator('.owner-action-menu button')).toHaveText(['编辑投票', '分享投票', '分享结果', '结束投票', '删除投票']);
  await menu.getByRole('button', { name: '分享结果', exact: true }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.getByText('结果链接已复制')).toBeVisible();
  expect(await page.evaluate(() => window.shareClipboardWrites)).toEqual([
    `${new URL(page.url()).origin}/poll/${pollId}/results`,
  ]);
});

test('foreign account cannot open result sharing via the creation query', async ({ page }) => {
  await mockApp(page, { accountId: '10000000-0000-4000-8000-000000000002' });
  await page.goto(`/poll/${pollId}/results?share=1`);
  await expect(page.getByRole('heading', { name: '浏览器测试投票' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: '把选择分享出去' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '分享结果' })).toHaveCount(0);
});

test('creating a poll persists one draft and restores its privacy and comments', async ({ page }) => {
  const state = await mockApp(page);
  await page.goto('/create');
  await page.locator('#poll-title').fill('午餐');
  await page.locator('.poll-visibility-choice input').uncheck();
  const trigger = page.getByRole('button', { name: /评论可见性/ });
  const menu = page.getByRole('group', { name: '评论可见性' });
  await trigger.click();
  await expect(menu.getByRole('button', { pressed: true })).toHaveText('结束后公开');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await trigger.click();
  await menu.getByRole('button', { name: '仅发起者和评论本人可见' }).click();
  await expect(menu).toBeHidden();
  await expect.poll(() => state.draft?.content?.commentMode).toBe('private');
  await page.reload();
  await expect(page.locator('#poll-title')).toHaveValue('午餐');
  await expect(trigger).toContainText('仅发起者和评论本人可见');
  await expect(page.locator('.poll-visibility-choice input')).not.toBeChecked();
  await page.getByRole('button', { name: '清空草稿' }).click();
  await page.locator('.modal-actions .danger-button').click();
  await expect.poll(() => state.draft?.content).toBeNull();
  await expect(page.locator('#poll-title')).toHaveValue('');
});

test('editing reorders stable option IDs and warns on unsaved navigation', async ({ page }) => {
  const state = await mockApp(page);
  await page.goto('/create?id=' + pollId);
  await expect(page.locator('#poll-title')).toHaveValue(state.polls[0].title);
  await page.getByRole('button', {name:'上移选项'}).click();
  await expect(page.locator('.option-fields input').first()).toHaveValue('选项乙');
  await page.locator('.back-link').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.locator('.modal-actions .button-soft').click();
  await page.locator('.create-submit-footer button').click();
  await expect.poll(() => state.calls.find(x => x.name === 'save_poll')?.body.p_poll.options[0].name).toBe('选项乙');
  expect(state.calls.some(x => x.name === 'creation_draft')).toBe(false);
});

test('guest settings offer login and clear', async ({ page }) => {
  await mockApp(page, { accountId: null });
  await page.goto('/settings/preferences');
  await expect(page.locator('a[href*="/auth?"]')).toBeVisible();
  await expect(page.locator('.settings-provider-row')).toHaveCount(0);
  await expect(page.locator('.settings-row-danger')).toBeVisible();
});

test('publication clears the cloud draft and records a minimal event', async ({ page }) => {
  const state = await mockApp(page);
  await page.goto('/create');
  await page.locator('#poll-title').fill('午餐');
  await page.locator('.option-fields input').first().fill('米饭');
  await page.locator('.option-fields input').last().fill('面条');
  await page.locator('.create-submit-footer button').click();
  await expect.poll(() => state.calls.find(c => c.name === 'record_flow')?.body).toEqual({p_event:'publish', p_success:true});
  expect(state.draft.content).toBeNull();
  expect(state.calls.find(c => c.name === 'publish_draft').body.p_poll.commentMode).toBe('afterClose');
  await page.goto('/create');
  await expect(page.locator('#poll-title')).toHaveValue('');
});

test('a conflicting draft requires a decision before overwriting the other device', async ({ page }) => {
  const state = await mockApp(page);
  await page.goto('/create');
  await page.locator('#poll-title').fill('First');
  await expect.poll(() => state.draft?.content?.title).toBe('First');
  state.draft = { ...state.draft, revision: 'other', content: { ...state.draft.content, title: 'Cloud' } };
  await page.locator('#poll-title').fill('Local');
  await page.getByRole('button', { name: '加载云端' }).click();
  await expect(page.locator('#poll-title')).toHaveValue('Cloud');
  expect(state.draft.content.title).toBe('Cloud');
});

test('settings show account security and omit the paused deletion action', async ({page}) => {
  await mockApp(page, { verifiedEmail: true });
  await page.goto('/settings/preferences');
  await expect(page.getByText('Google', { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: '账号与安全' }).click();
  await expect(page.getByRole('heading', { name: '账号与安全' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Google/ })).toBeVisible();
  await expect(page.getByRole('button', { name: '设置新密码' })).toBeVisible();
  await expect(page.getByRole('button',{name:/注销/})).toHaveCount(0);
});

test('owner can hide and restore a comment without changing votes', async ({page}) => {
  const state = await mockApp(page);
  state.comments = [{id:'comment-1',poll_id:pollId,voter_id:'someone',body:'理由',nickname:'测试用户',avatar:'🦊',created_at:new Date().toISOString()}];
  await page.goto('/poll/' + pollId + '/results');
  await page.getByRole('button',{name:'隐藏',exact:true}).click();
  await page.getByRole('button',{name:'恢复',exact:true}).click();
  await expect(page.getByRole('button',{name:'隐藏',exact:true})).toBeVisible();
  expect(state.calls.filter(c=>c.name==='moderate_comment').map(c=>c.body.p_hidden)).toEqual([true,false]);
  expect(state.calls.some(c=>c.name==='submit_ballot')).toBe(false);
});

test('deleted link displays a tombstone and stops polling', async ({page}) => {
  await page.clock.install();
  const state = await mockApp(page);
  state.polls = [];
  await page.route('**/rpc/get_poll_by_link', route => route.fulfill({json:{deleted:true}}));
  await page.goto('/poll/' + pollId + '/results');
  await expect(page.getByText('投票已删除')).toBeVisible();
  const reads = state.requests.length;
  await page.clock.fastForward(31000);
  expect(state.requests.length).toBe(reads);
});

test('poll details and comments load before the v1.6 columns are deployed', async ({ page }) => {
  const state = await mockApp(page, { closed: true });
  state.comments = [{ id: 'legacy', poll_id: pollId, voter_id: 'someone', body: '原有评论',
    nickname: '测试用户', avatar: '🦊', created_at: new Date().toISOString() }];
  const missing = new Set();
  await page.route(/\/rest\/v1\/(polls|poll_comments)\?/, route => {
    const url = new URL(route.request().url());
    const table = url.pathname.split('/').pop();
    const field = table === 'polls' ? 'comment_mode' : 'hidden';
    if (!url.searchParams.get('select')?.split(',').includes(field)) return route.fallback();
    missing.add(field);
    return route.fulfill({ status: 400, json: { code: '42703', message: `column ${table}.${field} does not exist` } });
  });
  await page.goto(`/poll/${pollId}/results`);
  await expect(page.getByText('浏览器测试投票').first()).toBeVisible();
  await expect(page.getByText('原有评论')).toBeVisible();
  expect(missing).toEqual(new Set(['comment_mode', 'hidden']));
});
