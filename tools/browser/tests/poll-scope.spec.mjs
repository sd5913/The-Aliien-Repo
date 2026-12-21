import { test, expect } from '@playwright/test';
import { mockApp, pollId } from './fixtures.mjs';

test('results request ballots and comments only for the selected poll', async ({ page }) => {
  const state = await mockApp(page);
  state.polls.push({ ...state.polls[0], id: '20000000-0000-4000-8000-000000000002' });
  await page.goto(`/poll/${pollId}/results`);
  await expect(page.getByRole('heading', { name: '浏览器测试投票' })).toBeVisible();

  for (const [table, filter] of [['polls', 'id'], ['votes', 'poll_id'], ['poll_comments', 'poll_id']]) {
    const requests = state.requests.filter((request) => request.path === `/rest/v1/${table}`);
    expect(requests.length).toBeGreaterThan(0);
    for (const request of requests) {
      expect(new URLSearchParams(request.search).get(filter)).toBe(`eq.${pollId}`);
    }
  }
});

test('new polls render without fetching poll data, while editing reads only the selected poll and its votes', async ({ page }) => {
  const state = await mockApp(page);
  await page.goto('/create');
  await expect(page.getByRole('textbox').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: '发起投票', exact: true })).toBeVisible();
  const optionLabels = page.locator('.option-letter');
  await expect(optionLabels).toHaveText(['A 选项', 'B 选项']);
  await page.getByRole('button', { name: '添加选项', exact: true }).click();
  await expect(optionLabels).toHaveText(['A 选项', 'B 选项', 'C 选项']);
  await expect(page.getByRole('button', { name: '截止时间 暂不设置' })).toBeVisible();
  await expect(page.locator('label[for="poll-title"]')).toHaveCSS('font-size', '16px');
  await expect(page.locator('#poll-title')).toHaveCSS('font-size', '16px');
  expect(state.requests).toEqual([]);

  await page.goto(`/create?id=${pollId}`);
  await expect(page.getByRole('textbox').first()).toHaveValue('浏览器测试投票');
  expect(new Set(state.requests.map(request => request.path))).toEqual(new Set(['/rest/v1/polls', '/rest/v1/votes']));
  for (const request of state.requests) {
    const filter = request.path === '/rest/v1/polls' ? 'id' : 'poll_id';
    expect(new URLSearchParams(request.search).get(filter)).toBe(`eq.${pollId}`);
  }
});

test.describe('deadline selection', () => {
  test.use({ timezoneId: 'Asia/Shanghai' });

  test('a custom deadline survives a reload and can be cleared while editing', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-02T15:55:00Z'));
    const state = await mockApp(page);
    await page.goto('/create');
    await page.getByLabel('投票标题').fill('跨天截止测试');
    await page.getByLabel('选项 1 名称').fill('今天');
    await page.getByLabel('选项 2 名称').fill('明天');
    await page.getByRole('button', { name: '截止时间 暂不设置' }).click();
    let picker = page.getByRole('dialog', { name: '截止时间' });
    await picker.getByLabel('日期', { exact: true }).fill('2026-12-02');
    await picker.getByLabel('时间', { exact: true }).fill('23:50');
    await expect(picker.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
    await picker.getByLabel('日期', { exact: true }).fill('2026-12-03');
    await picker.getByLabel('时间', { exact: true }).fill('00:05');
    await picker.getByRole('button', { name: '保存', exact: true }).click();
    await page.reload();
    await page.getByRole('button', { name: /^截止时间 .*00:05/ }).click();
    picker = page.getByRole('dialog', { name: '截止时间' });
    await expect(picker.getByLabel('日期', { exact: true })).toHaveValue('2026-12-03');
    await expect(picker.getByLabel('时间', { exact: true })).toHaveValue('00:05');
    await picker.getByRole('button', { name: '取消', exact: true }).click();
    await page.getByRole('button', { name: '发起投票', exact: true }).click();
    await expect(page).toHaveURL(url => url.searchParams.get('share') === '1');
    const saved = state.calls.find(({ name }) => name === 'publish_draft').body.p_poll;
    expect(saved.endsAt).toBe('2026-12-02T16:05:00.000Z');

    await page.goto('/create?id=' + saved.id);
    await page.getByRole('button', { name: /^截止时间 .*00:05/ }).click();
    await expect(picker.getByLabel('日期', { exact: true })).toHaveValue('2026-12-03');
    await expect(picker.getByLabel('时间', { exact: true })).toHaveValue('00:05');
    await picker.getByRole('button', { name: '取消', exact: true }).click();
    await page.getByRole('button', { name: '暂不设置', exact: true }).click();
    await page.getByRole('button', { name: '保存修改', exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === '/poll/' + saved.id + '/results');
    expect(state.calls.filter(({ name }) => name === 'save_poll').at(-1).body.p_poll.endsAt).toBeUndefined();
  });
});
