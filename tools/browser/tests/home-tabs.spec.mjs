import { test, expect } from '@playwright/test';
import { mockApp, owner, pollId } from './fixtures.mjs';

test('guest recent is empty, square is a separate panel, keyboard tabs work', async ({ page }) => {
  await mockApp(page, { accountId: null });
  await page.goto('/');
  const squareTab = page.getByRole('tab', { name: '广场', exact: true });
  await expect(squareTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('添加正在考虑的选项', { exact: true })).toBeVisible();
  await expect(page.getByText('分享链接或图片,听听大家的想法', { exact: true })).toBeVisible();
  await expect(page.getByText('参考投票和留言，帮你理清思路。', { exact: true })).toBeVisible();
  await expect(page.getByText('发现大家的选择', { exact: true })).toHaveCount(0);
  const square = page.getByRole('tabpanel', { name: '广场', exact: true });
  await expect(square.getByRole('heading', { name: '广场', exact: true })).toHaveCount(0);
  await expect(square.locator('.home-square-description')).toHaveText('仅通过链接分享的投票不会进入广场。');
  await expect(square.getByRole('link', { name: '浏览器测试投票' })).toBeVisible();
  const squareSpacing = await square.evaluate(panel => {
    const tabBar = panel.previousElementSibling.getBoundingClientRect();
    const description = panel.querySelector('.home-square-description').getBoundingClientRect();
    const cards = panel.querySelector('.poll-card-list').getBoundingClientRect();
    return [description.top - tabBar.bottom, cards.top - description.bottom];
  });
  expect(squareSpacing).toEqual([16, 12]);
  await expect(page.getByRole('button', { name: '分享投票' })).toHaveCount(0);
  await squareTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: '最近', exact: true })).toHaveAttribute('aria-selected', 'true');
  const recent = page.getByRole('tabpanel', { name: '最近', exact: true });
  await expect(recent.getByRole('heading', { name: '还没有最近投票' })).toBeVisible();
  await expect(recent.getByRole('heading', { name: '最近投票', exact: true })).toHaveCount(0);
  const recentSpacing = await recent.evaluate(panel => {
    const tabBar = panel.parentElement.querySelector('.home-poll-tabs').getBoundingClientRect();
    const emptyState = panel.querySelector('.home-recent-empty').getBoundingClientRect();
    return emptyState.top - tabBar.bottom;
  });
  expect(recentSpacing).toBe(16);
  await expect(page.getByText('一起做决定', { exact: true })).toHaveCount(0);
  await expect(page.locator('.home-square')).toBeHidden();
  await page.keyboard.press('Home');
  await expect(squareTab).toBeFocused();
  await expect(page.locator('#home-recent-panel')).toBeHidden();
});

test('recent displays only other people’s polls I voted in and omits identity badges', async ({ page }) => {
  const state = await mockApp(page, { legacyRecentPolls: true });
  const base = state.polls[0];
  const votedId = '20000000-0000-4000-8000-000000000002';
  state.polls.push({ ...base, id: votedId, owner_id: 'other', title: '旧题最近参与', created_at: '2025-01-01T00:00:00Z' });
  state.votes = [pollId, votedId].map((id, index) => ({ id: `vote-${index}`, poll_id: id,
    voter_id: owner, ranking: [],
    created_at: index ? '2026-11-22T00:00:00Z' : '2026-01-02T00:00:00Z' }));
  await page.addInitScript(() => localStorage.setItem('bothpls:voter:v1', JSON.stringify({
    id: '70000000-0000-4000-8000-000000000001', nickname: '测试投票者', avatar: '🐱', participantReady: true, participantToken: 'c'.repeat(64),
  })));
  await page.goto('/');
  await page.getByRole('tab', { name: '最近', exact: true }).click();
  const cards = page.locator('#home-recent-panel .my-poll-card');
  await expect(cards).toHaveCount(1);
  await expect(cards.getByRole('link', { name: '旧题最近参与' })).toHaveAttribute('href', `/poll/${votedId}/results?returnTo=%2F`);
  await expect(cards.locator('.poll-identity-badges')).toHaveCount(0);
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: base.title })).toBeVisible();
});

for (const soft of [false, true]) {
  test(`quick create returns through auth for ${soft ? 'soft identity' : 'guest'}`, async ({ page }) => {
    await mockApp(page, { accountId: null });
    if (soft) await page.addInitScript(() => localStorage.setItem('bothpls:voter:v1', JSON.stringify({
      id: '70000000-0000-4000-8000-000000000001', nickname: '测试投票者', avatar: '🐱', participantReady: true, participantToken: 'c'.repeat(64),
    })));
    await page.goto('/');
    await page.locator('.home-welcome').getByRole('link', { name: '发起投票', exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === '/auth' && url.searchParams.get('returnTo') === '/create');
  });
}

test('square excludes private, manually ended and expired polls before publication ordering', async ({ page }) => {
  const state = await mockApp(page, { accountId: null });
  const base = state.polls[0];
  state.polls = [
    { ...base, title: '较早公开', created_at: '2026-01-01T00:00:00Z' },
    { ...base, id: '20000000-0000-4000-8000-000000000002', title: '最新公开', created_at: '2026-02-01T00:00:00Z' },
    { ...base, id: '20000000-0000-4000-8000-000000000003', title: '非公开', is_public: false },
    { ...base, id: '20000000-0000-4000-8000-000000000004', title: '手动结束', status: 'closed' },
    { ...base, id: '20000000-0000-4000-8000-000000000005', title: '已过期', closed_at: '2025-01-01T00:00:00Z' },
  ];
  await page.goto('/');
  await page.getByRole('tab', { name: '广场', exact: true }).click();
  const cards = page.locator('.home-square .my-poll-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText('最新公开');
  await expect(cards.last()).toContainText('较早公开');
  await expect(page.locator('.home-square').getByText('查看结果', { exact: true })).toHaveCount(0);
});
