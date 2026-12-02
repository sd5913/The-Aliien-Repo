import { test, expect } from '@playwright/test';
import { mockApp, owner, optionA } from './fixtures.mjs';

async function seed(page) {
  const state = await mockApp(page, { closed: true });
  const base = state.polls[0];
  state.polls = Array.from({ length: 25 }, (_, index) => ({ ...base,
    id: `20000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    title: `历史投票 ${index + 1}`, created_at: new Date(Date.parse('2026-01-01') + index * 1000).toISOString(),
    owner_id: '10000000-0000-4000-8000-000000000099',
  }));
  state.votes = state.polls.map((poll, index) => ({ id: `vote-${index}`, poll_id: poll.id, voter_id: owner,
    ranking: [optionA], created_at: new Date(Date.parse('2026-01-02') + index * 1000).toISOString() }));
  state.polls.push({ ...base, id: '20000000-0000-4000-8000-000000000099', title: '自己创建的投票', created_at: '2026-01-03T00:00:00Z' });
  return state;
}
const panel = page => page.locator('#home-recent-panel');

const cards = page => panel(page).locator('.my-poll-card');
const more = page => panel(page).getByRole('button', { name: '载入更多投票' });

async function openRecent(page) {
  await page.goto('/');
  await page.locator('#home-recent-tab').click();
  await expect(cards(page)).toHaveCount(10);
}

test('scrolling appends recent polls and the same session keeps the loaded batches', async ({ page }) => {
  const state = await seed(page);
  const requestedPages = () => state.calls.filter(call => call.name === 'recent_polls').map(call => call.body.p_page);
  await openRecent(page);
  expect(requestedPages()).toEqual([0]);

  await more(page).scrollIntoViewIfNeeded();
  await expect(cards(page)).toHaveCount(20);
  await expect(cards(page).first()).toContainText('历史投票 25');
  await expect(cards(page).last()).toContainText('历史投票 6');

  await state.signIn();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(requestedPages).toEqual([0, 1, 0, 1]);
  await expect(cards(page)).toHaveCount(20);

  await more(page).scrollIntoViewIfNeeded();
  await expect(cards(page)).toHaveCount(25);
  await expect(cards(page).first()).toContainText('历史投票 25');
  await expect(cards(page).last()).toContainText('历史投票 1');
  await expect(more(page)).toHaveCount(0);
  await expect(panel(page).getByRole('navigation')).toHaveCount(0);
  expect(requestedPages()).toEqual([0, 1, 0, 1, 2]);
});

test('an older RPC can page past a batch containing only owned polls', async ({ page }) => {
  const state = await mockApp(page, { legacyRecentPolls: true });
  const base = state.polls[0];
  state.polls = Array.from({ length: 10 }, (_, index) => ({ ...base,
    id: `20000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    title: `自己创建 ${index + 1}`, created_at: '2026-02-01T00:00:00Z',
  }));
  const votedId = '20000000-0000-4000-8000-000000000011';
  state.polls.push({ ...base, id: votedId, title: '他人投票', owner_id: '10000000-0000-4000-8000-000000000099' });
  state.votes = [{ id: 'older-vote', poll_id: votedId, voter_id: owner, ranking: [optionA], created_at: '2026-01-02T00:00:00Z' }];
  await page.goto('/');
  await page.locator('#home-recent-tab').click();
  await expect(cards(page).getByRole('heading', { name: '他人投票' })).toBeVisible();
  await expect(cards(page)).toHaveCount(1);
  expect(state.calls.filter(call => call.name === 'recent_polls').map(call => call.body.p_page)).toEqual([0, 1]);
});

test('a failed append keeps existing cards and retries the same batch', async ({ page }) => {
  const state = await seed(page);
  let fail = true;
  await page.route('**/rest/v1/rpc/recent_polls', route => {
    if (fail && route.request().postDataJSON().p_page === 1) return route.fulfill({
      status: 500, json: { message: 'unavailable' },
    });
    return route.fallback();
  });
  await openRecent(page);
  await more(page).scrollIntoViewIfNeeded();
  await expect(panel(page).getByRole('status')).toContainText('投票加载失败');
  await expect(cards(page)).toHaveCount(10);
  fail = false;
  await more(page).click();
  await expect(cards(page)).toHaveCount(20);
  await expect(cards(page).first()).toContainText('历史投票 25');
  expect(state.calls.filter(call => call.name === 'recent_polls').map(call => call.body.p_page)).toEqual([0, 1]);
});
