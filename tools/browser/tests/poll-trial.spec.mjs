import { test, expect } from '@playwright/test';
import { mockApp, optionA, pollId } from './fixtures.mjs';

test('long numeric comments wrap inside the results without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const state = await mockApp(page, { accountId: '10000000-0000-4000-8000-000000000099' });
  const digits = '1234567890'.repeat(20);
  await page.goto(`/poll/${pollId}`);
  await page.getByRole('button', { name: '选择当前选项 A' }).click();
  const commentInput = page.locator('#vote-comment');
  await commentInput.fill(digits);
  await expect(commentInput).toHaveValue(digits);
  expect(await commentInput.evaluate((input) => input.scrollWidth - input.clientWidth)).toBe(0);
  await page.getByRole('button', { name: '提交我的选择' }).click();
  await expect(page).toHaveURL((url) => url.pathname === `/poll/${pollId}/results`);
  expect(state.comments[0]?.body).toBe(digits);

  const comment = page.locator('.comment-copy').getByText(digits, { exact: true });
  await expect(comment).toBeVisible();
  const layout = await comment.evaluate((body) => {
    const bounds = body.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(body);
    const lines = [...range.getClientRects()];
    const main = body.closest('main');
    return {
      lineCount: lines.length,
      allLinesFit: lines.every((line) => line.left >= bounds.left - 1 && line.right <= bounds.right + 1),
      horizontalOverflow: main.scrollWidth - main.clientWidth,
    };
  });
  expect(layout.lineCount).toBeGreaterThan(1);
  expect(layout.allLinesFit).toBe(true);
  expect(layout.horizontalOverflow).toBe(0);
});

test('a voter can submit, reopen, edit, and clear a comment on a disposable poll', async ({ page }) => {
  const voter = '10000000-0000-4000-8000-000000000099';
  const state = await mockApp(page, { accountId: voter, nickname: 'jelly', avatar: '🌷' });
  state.polls[0].is_public = false;
  const votingLink = '/poll/' + pollId;
  const isResultsPage = (url) => url.pathname === votingLink + '/results';
  const comment = page.locator('#vote-comment');
  const choice = page.getByRole('button', { name: '选择当前选项 A', exact: false });
  const updateVote = page.getByRole('button', { name: '提交修改' });
  const edit = page.getByRole('button', { name: '编辑', exact: true });
  const deleteDialog = page.getByRole('dialog', { name: '确定删除这则留言？' });

  await page.goto(votingLink);
  const draftHint = '未提交的留言草稿仅保存在此浏览器。';
  const editHint = '提交后仍可修改，直至投票结束。';
  await expect(page.getByText(draftHint, { exact: true })).toBeVisible();
  await expect(page.getByText(editHint, { exact: true })).toHaveCount(0);
  await expect(page.locator('label[for="vote-comment"]')).toHaveCSS('font-size', '16px');
  await expect(comment).toHaveCSS('font-size', '16px');
  await expect(comment).toHaveAccessibleDescription(draftHint);
  await expect(page.getByText('未选中', { exact: true })).toBeVisible();
  await expect(choice).toHaveText('选择 A');
  await expect(choice).toHaveAttribute('aria-pressed', 'false');
  await expect(choice).toHaveCSS('height', '40px');
  await expect(choice).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(choice).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  const unselectedWidth = await choice.evaluate(button => button.offsetWidth);
  const buttonBackground = await choice.evaluate(button => getComputedStyle(button).backgroundColor);
  await choice.click();
  await expect(page.getByText('未选中', { exact: true })).toHaveCount(0);
  await expect(choice).toHaveCSS('height', '40px');
  await expect(choice).toHaveCSS('background-color', buttonBackground);
  await expect(choice).toHaveCSS('border-top-color', 'rgb(124, 58, 237)');
  expect(await choice.evaluate(button => button.offsetWidth)).toBe(unselectedWidth);
  await comment.fill('试用留言');
  await page.getByRole('button', { name: '提交我的选择' }).click();
  await expect(page).toHaveURL(isResultsPage);
  expect(state.votes).toHaveLength(1);
  expect(state.comments).toHaveLength(1);
  const savedComment = { ...state.comments[0] };
  const savedVote = state.votes[0];
  await expect(page.getByRole('heading', { name: '我的留言' })).toBeVisible();
  await expect(page.getByText('试用留言', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('试用留言', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: '修改我的投票' }).click();
  await page.reload();
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await expect(choice).toHaveText('已选择 A');
  await expect(updateVote).toHaveCSS('background-image', /linear-gradient/);
  await expect(page.getByText('你已投票，可在截止前回来修改。', { exact: true })).toHaveCount(0);
  await expect(page.getByText(editHint, { exact: true })).toHaveCount(0);
  const card = page.getByRole('article', { name: '我的留言' });
  await expect(card.getByText('jelly', { exact: true })).toBeVisible();
  await expect(card.locator('.comment-avatar')).toHaveText('🌷');
  await expect(card.locator('time')).toHaveAttribute('datetime', savedComment.created_at);
  await expect(card.locator('time')).toBeVisible();
  await expect(page.getByText('试用留言', { exact: true })).toBeVisible();
  await expect(comment).toHaveCount(0);
  await expect(page.getByText(draftHint, { exact: true })).toHaveCount(0);
  await edit.click();
  const editorTitle = card.getByRole('heading', { name: '修改留言' });
  await expect(card.getByRole('textbox', { name: '修改留言' })).toBeFocused();
  await expect(card.locator('time')).toHaveCount(0);
  await expect(comment).toHaveValue('试用留言');
  const submitComment = card.getByRole('button', { name: '保存', exact: true });
  await expect(card.getByRole('button', { name: '删除留言' })).toHaveCount(0);
  await expect(submitComment).toBeDisabled();
  const titleBounds = await editorTitle.boundingBox();
  const editorBounds = await comment.boundingBox();
  const submitBounds = await submitComment.boundingBox();
  expect(editorBounds.y - titleBounds.y - titleBounds.height).toBeGreaterThanOrEqual(12);
  expect(submitBounds.y - editorBounds.y - editorBounds.height).toBeGreaterThanOrEqual(12);
  await comment.fill('取消这次修改');
  await card.getByRole('button', { name: '取消', exact: true }).click();
  await expect(card.getByText('试用留言', { exact: true })).toBeVisible();
  expect(state.calls.filter(({ name }) => name === 'update_comment')).toHaveLength(0);
  await edit.click();
  await expect(comment).toHaveValue('试用留言');
  await comment.fill('修改后的试用留言');
  await page.getByRole('button', { name: '下一个选项' }).click();
  await page.getByRole('button', { name: '选择当前选项 B', exact: false }).click();
  await submitComment.click();
  await expect(card.getByText('修改后的试用留言', { exact: true })).toBeVisible();
  await expect(comment).toHaveCount(0);
  await expect(card.locator('time')).toHaveAttribute('datetime', savedComment.created_at);
  await expect(card.getByRole('button', { name: '删除留言' })).toBeVisible();
  await expect(page.getByText('留言已更新，投票选择维持不变')).toBeVisible();
  expect(state.comments).toEqual([{ ...savedComment, body: '修改后的试用留言' }]);
  expect(state.votes).toEqual([savedVote]);
  expect(state.calls.filter(({ name }) => name === 'update_comment')).toHaveLength(1);
  expect(state.calls.filter(({ name }) => name === 'submit_ballot')).toHaveLength(1);

  await page.goto(votingLink);
  await page.getByRole('button', { name: '上一个选项' }).click();
  await choice.click();
  await expect(page.getByText('修改后的试用留言', { exact: true })).toBeVisible();
  await edit.click();
  await expect(comment).toHaveValue('修改后的试用留言');
  await comment.fill('');
  await updateVote.click();
  await expect(deleteDialog).toBeVisible();
  await deleteDialog.getByRole('button', { name: '取消' }).click();
  await expect(deleteDialog).toHaveCount(0);
  expect(state.calls.filter(({ name }) => name === 'submit_ballot')).toHaveLength(1);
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

test('a comment edit is rejected if the poll closes before the browser refreshes', async ({ page }) => {
  const voter = '10000000-0000-4000-8000-000000000099';
  const state = await mockApp(page, { accountId: voter });
  const vote = { id: 'vote-1', poll_id: pollId, voter_id: voter, ranking: [optionA], created_at: state.polls[0].created_at };
  state.votes = [vote];
  state.comments = [
    { id: 'mine', poll_id: pollId, voter_id: voter, nickname: '测试账号', body: '已提交的留言', option_id: optionA, created_at: vote.created_at },
  ];

  await page.goto('/poll/' + pollId + '/results');
  await page.getByRole('link', { name: '修改我的投票' }).click();
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.locator('#vote-comment').fill('未保存的修改');
  state.polls[0].status = 'closed';
  await page.getByRole('article', { name: '我的留言' }).getByRole('button', { name: '保存', exact: true }).click();

  await expect(page.getByText('投票已结束，留言不能编辑。')).toBeVisible();
  expect(state.calls.filter(({ name }) => name === 'update_comment')).toHaveLength(1);
  expect(state.comments[0].body).toBe('已提交的留言');
  expect(state.votes).toEqual([vote]);
});

for (const closed of [false, true]) {
  test(`${closed ? 'closed' : 'open'} public results are read-only for voters and deletion requires confirmation on the edit page`, async ({ page }) => {
    const voter = '10000000-0000-4000-8000-000000000099';
    const state = await mockApp(page, { accountId: voter, closed });
    const vote = { id: 'vote-1', poll_id: pollId, voter_id: voter, ranking: [optionA], created_at: state.polls[0].created_at };
    state.votes = [vote];
    state.comments = [
      { id: 'mine', poll_id: pollId, voter_id: voter, nickname: '测试账号', body: '我的已提交理由', option_id: optionA, created_at: vote.created_at },
      { id: 'other', poll_id: pollId, voter_id: 'other', nickname: '另一位朋友', body: '另一位朋友的理由', option_id: optionA, created_at: vote.created_at },
    ];

    const results = '/poll/' + pollId + '/results';
    const manageVote = page.getByRole('link', { name: '修改我的投票' });
    await page.goto(closed ? '/poll/' + pollId : results);
    await expect(page).toHaveURL((url) => url.pathname === results);
    await expect(page.locator('.topbar .page-header-title + .status-pill')).toHaveText(closed ? '已结束' : '进行中');
    await expect(page.locator('.results-heading .status-pill')).toHaveCount(0);
    await expect(page.getByText(/目前领先|得票最多|并列领先/)).toHaveCount(0);
    await expect(page.getByText('1 位朋友参与', { exact: true })).toBeVisible();
    await expect(page.getByText('结果按得票比例显示', { exact: false })).toHaveCount(0);
    await expect(page.getByText(/投票结束后.*公开/)).toHaveCount(0);
    await expect(page.getByText('我的已提交理由', { exact: true })).toBeVisible();
    await expect(page.getByText('另一位朋友的理由', { exact: true })).toHaveCount(closed ? 1 : 0);
    await expect(page.locator('.comment-row button')).toHaveCount(0);
    await manageVote.click();
    const comment = page.locator('#vote-comment');
    await expect(page.getByText('我的已提交理由', { exact: true })).toBeVisible();
    await expect(comment).toHaveCount(0);
    const edit = page.getByRole('button', { name: '编辑', exact: true });
    const remove = page.getByRole('button', { name: '删除留言', exact: true });
    const dialog = page.getByRole('dialog', { name: '确定删除这则留言？' });

    if (closed) {
      await page.reload();
      await expect(page.locator('.vote-cup-confirm')).toHaveCount(0);
      await expect(page.getByRole('button', { name: '提交修改' })).toHaveCount(0);
      await expect(edit).toHaveCount(0);
      await expect(comment).toHaveCount(0);
      await expect(page.getByText('投票已结束，留言不能编辑。', { exact: true })).toBeVisible();
    }

    await remove.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '取消' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(remove).toBeVisible();
    expect(state.calls.filter(({ name }) => name === 'delete_comment')).toHaveLength(0);

    if (!closed) {
      await edit.click();
      await comment.fill('未提交的留言草稿');
      await expect(remove).toHaveCount(0);
      await page.reload();
    }
    await remove.click();
    await dialog.getByRole('button', { name: '删除留言' }).click();
    await expect(page.getByText('留言已删除，投票选择维持不变')).toBeVisible();
    await expect(page.getByText('我的已提交理由', { exact: true })).toHaveCount(0);
    expect(state.calls.filter(({ name }) => name === 'update_comment')).toHaveLength(0);
    expect(state.calls.filter(({ name }) => name === 'delete_comment')).toMatchObject([{ body: { p_comment_id: 'mine', p_voter_id: voter } }]);
    expect(state.calls.filter(({ name }) => name === 'submit_ballot')).toHaveLength(0);
    expect(state.votes).toEqual([vote]);

    await page.reload();
    await expect(page.locator('.comment-row')).toHaveCount(closed ? 1 : 0);
    if (closed) {
      await expect(manageVote).toHaveCount(0);
    } else {
      await manageVote.click();
      await expect(comment).toHaveValue('');
    }
  });
}
