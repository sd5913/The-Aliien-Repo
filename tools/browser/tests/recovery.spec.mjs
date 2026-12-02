import { test, expect } from '@playwright/test';
import { mockApp, owner, pollId, optionA, optionB } from './fixtures.mjs';

test('create draft survives a reload and clears after successful publishing', async ({ page }) => {
  await mockApp(page);
  await page.goto('/create');
  const restored = page.locator('.toast-message').filter({ hasText: '已还原上次未提交的草稿' });
  await expect(restored).toHaveCount(0);
  await page.getByLabel('投票标题').fill('未提交的草稿');
  await page.getByLabel('选项 1 名称').fill('草稿选项甲');
  await page.getByLabel('选项 2 名称').fill('草稿选项乙');
  await page.reload();
  await expect(page.getByLabel('投票标题')).toHaveValue('未提交的草稿');
  await expect(page.getByLabel('选项 1 名称')).toHaveValue('草稿选项甲');
  await expect(restored).toBeVisible();
  await expect(page.locator('#create-poll-form').getByText('已还原上次未提交的草稿')).toHaveCount(0);
  await expect(restored).toHaveCount(0);
  await expect(page.getByLabel('投票标题')).toHaveValue('未提交的草稿');
  await page.getByRole('button', { name: '发起投票', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '把选择分享出去' })).toBeVisible();
  expect(await page.evaluate((id) => localStorage.getItem(`bothpls:draft:create:${id}:new`), owner)).toBeNull();
});

test('voter selection and optional comment survive a background refresh and reload', async ({ page }) => {
  await mockApp(page, { accountId: '10000000-0000-4000-8000-000000000099' });
  await page.goto(`/poll/${pollId}`);
  const choice = page.getByRole('button', { name: '选择当前选项 A', exact: false });
  const comment = page.getByPlaceholder('说说你为甚么喜欢这个选项');
  await choice.click();
  await comment.fill('还没有提交的理由');

  const refresh = page.waitForResponse((response) => response.url().includes('/rest/v1/poll_comments'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await refresh;
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await expect(comment).toHaveValue('还没有提交的理由');

  await page.reload();
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await expect(comment).toHaveValue('还没有提交的理由');
});

test('switching poll links closes the previous poll’s comment deletion dialog', async ({ page }) => {
  const voter = '10000000-0000-4000-8000-000000000099';
  const secondPollId = '20000000-0000-4000-8000-000000000002';
  const state = await mockApp(page, { accountId: voter });
  const firstPoll = state.polls[0];
  state.polls.push({
    ...firstPoll, id: secondPollId, title: '第二份投票',
    poll_options: firstPoll.poll_options.map((option, index) => ({
      ...option, poll_id: secondPollId, id: '40000000-0000-4000-8000-00000000000' + (index + 1),
    })),
  });
  state.votes = [{
    id: '90000000-0000-4000-8000-000000000001',
    poll_id: pollId, voter_id: voter, ranking: [optionB], created_at: firstPoll.created_at,
  }];
  state.comments = [{
    id: '80000000-0000-4000-8000-000000000001',
    poll_id: pollId, voter_id: voter, nickname: '测试账号', avatar: '', body: '第一份投票的留言',
    option_id: optionB, created_at: firstPoll.created_at,
  }];

  await page.goto('/poll/' + pollId);
  const comment = page.locator('#vote-comment');
  await expect(page.getByText('第一份投票的留言', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await expect(comment).toHaveValue('第一份投票的留言');
  await comment.fill('');
  await page.getByRole('button', { name: '提交修改' }).click();
  const deleteDialog = page.getByRole('dialog', { name: '确定删除这则留言？' });
  await expect(deleteDialog).toBeVisible();

  state.comments = [];
  // Simulate same-document browser navigation without remounting the application.
  await page.evaluate((id) => {
    const nextEntry = { ...history.state, idx: (history.state?.idx ?? 0) + 1, key: id };
    history.pushState(nextEntry, '', '/poll/' + id);
    window.dispatchEvent(new PopStateEvent('popstate', { state: nextEntry }));
  }, secondPollId);
  await expect(page.getByRole('heading', { name: '第二份投票' })).toBeVisible();
  await expect(deleteDialog).toHaveCount(0);
  await expect(comment).toHaveValue('');
  await expect(page.getByRole('button', { name: '提交我的选择' })).toBeDisabled();
  expect(state.calls.filter(({ name }) => ['submit_ballot', 'delete_comment'].includes(name))).toHaveLength(0);
});

test('visible results refresh vote counts and percentages', async ({ page }) => {
  await page.clock.install();
  const state = await mockApp(page);
  await page.goto(`/poll/${pollId}/results`);
  await expect(page.getByRole('heading', { name: '浏览器测试投票' })).toBeVisible();
  const vote = (id, option) => ({ id, poll_id: pollId, voter_id: id, ranking: [option], created_at: '2026-01-01T00:00:00Z' });
  state.votes = [vote('a', optionA), vote('b', optionB)];
  await page.clock.fastForward(10050);
  const options = page.locator('.result-option-row');
  await expect(options.nth(0)).toContainText('50%');
  await expect(options.nth(1)).toContainText('50%');
  state.votes.push(vote('c', optionA));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(options.nth(0)).toContainText('67%');
  await expect(options.nth(1)).toContainText('33%');
});

test('deadline changes the open result to a locked result without a reload', async ({ page }) => {
  await page.clock.install();
  const state = await mockApp(page);
  state.polls[0].closed_at = new Date(Date.now() + 2000).toISOString();
  await page.goto(`/poll/${pollId}/results`);
  await expect(page.getByRole('heading', { name: '浏览器测试投票' })).toBeVisible();
  await page.clock.fastForward(2500);
  await expect(page.locator('.topbar .status-pill')).toHaveText('已结束');
  await expect(page.getByText('投票已结束，不能提交或修改选择', { exact: false })).toBeVisible();
});
