import { test, expect } from '@playwright/test';
import { mockApp, optionA, pollId } from './fixtures.mjs';

test('a voter can submit, reopen, edit, and clear a comment on a disposable poll', async ({ page }) => {
  const voter = '10000000-0000-4000-8000-000000000099';
  const state = await mockApp(page, { accountId: voter });
  state.polls[0].is_public = false;
  const votingLink = '/poll/' + pollId;
  const isResultsPage = (url) => url.pathname === votingLink + '/results';
  const comment = page.locator('#vote-comment');
  const choice = page.getByRole('button', { name: '选择当前选项 A', exact: false });
  const updateVote = page.getByRole('button', { name: '提交修改' });
  const deleteDialog = page.getByRole('dialog', { name: '确定删除这则留言？' });

  await page.goto(votingLink);
  const draftHint = '未提交的留言草稿仅保存在此浏览器。';
  await expect(page.getByText(draftHint, { exact: true })).toBeVisible();
  await expect(comment).toHaveAccessibleDescription(draftHint);
  await choice.click();
  await comment.fill('试用留言');
  await page.getByRole('button', { name: '提交我的选择' }).click();
  await expect(page).toHaveURL(isResultsPage);
  expect(state.votes).toHaveLength(1);
  expect(state.comments).toHaveLength(1);
  const savedComment = state.comments[0];

  await page.goto(votingLink);
  await page.reload();
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await expect(comment).toHaveValue('试用留言');
  await comment.fill('修改后的试用留言');
  await updateVote.click();
  await expect(page).toHaveURL(isResultsPage);
  expect(state.comments).toEqual([{ ...savedComment, body: '修改后的试用留言' }]);

  await page.goto(votingLink);
  await expect(comment).toHaveValue('修改后的试用留言');
  await comment.fill('');
  await updateVote.click();
  await expect(deleteDialog).toBeVisible();
  await deleteDialog.getByRole('button', { name: '取消' }).click();
  await expect(deleteDialog).toHaveCount(0);
  expect(state.calls.filter(({ name }) => name === 'submit_ballot')).toHaveLength(2);
  expect(state.comments).toHaveLength(1);

  await updateVote.click();
  await deleteDialog.getByRole('button', { name: '删除并提交' }).click();
  await expect(page).toHaveURL(isResultsPage);
  expect(state.comments).toHaveLength(0);
  expect(state.votes).toHaveLength(1);
  expect(state.votes[0]).toMatchObject({ poll_id: pollId, voter_id: voter, ranking: [optionA] });

  await page.goto(votingLink);
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await expect(comment).toHaveValue('');
});
