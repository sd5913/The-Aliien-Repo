import { test, expect } from '@playwright/test';
import { mockApp, pollId, optionA, owner } from './fixtures.mjs';

async function setup(page, { locale = 'en-US', accountId = null } = {}) {
  const state = await mockApp(page, { accountId });
  state.polls[0].title = '週末の予定'; state.polls[0].description = '¿Qué prefieres?';
  state.polls[0].poll_options[0].label = '散步'; state.polls[0].poll_options[1].label = '커피';
  state.translationCalls = 0; state.targets = [];
  await page.addInitScript(locale => { if (!localStorage.getItem('bothpls:locale')) localStorage.setItem('bothpls:locale', locale); }, locale);
  await page.route('https://edge.microsoft.com/translate/translatetext?**', async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    const url = new URL(route.request().url());
    expect(url.searchParams.has('from')).toBe(false);
    const target = url.searchParams.get('to') === 'zh-CHS' ? 'zh-CN' : url.searchParams.get('to');
    state.targets.push(target);
    const words = target === 'zh-CN' ? ['周末计划', '你更喜欢什么？', '散步', '咖啡'] : target === 'ko' ? ['주말 계획', '무엇을 선호하나요?', '산책', '커피'] : ['Weekend plans', 'What do you prefer?', 'Take a walk', 'Coffee'];
    state.translationCalls++;
    const texts = route.request().postDataJSON();
    const translations = texts.map(text => state.translations?.[text] ?? (text === '新しい質問' ? 'Updated question' : words[['週末の予定', '¿Qué prefieres?', '散步', '커피'].indexOf(text)] ?? text));
    if (state.delay) await new Promise(resolve => setTimeout(resolve, state.delay));
    const result = translations.map(text => ({ translations: [{ text: state.empty ? '' : text, to: target }] }));
    if (state.incomplete) result.pop();
    await route.fulfill({ status: state.fail ? 502 : 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(state.fail ? { error: 'TRANSLATION_FAILED' } : result) });
  });
  return state;
}
for (const locale of ['zh-CN', 'en-US', 'ko-KR']) {
  test(`translation follows the selected language and original toggle with ${locale} UI`, async ({ page }, info) => {
    const state = await setup(page, { locale });
    const target = locale === 'zh-CN' ? 'zh-CN' : locale === 'ko-KR' ? 'ko' : 'en';
    const words = target === 'zh-CN' ? ['周末计划', '你更喜欢什么？', '散步', '咖啡'] : target === 'ko' ? ['주말 계획', '무엇을 선호하나요?', '산책', '커피'] : ['Weekend plans', 'What do you prefer?', 'Take a walk', 'Coffee'];
    await page.goto(`/poll/${pollId}`);
    await expect(page.locator('.voting-title h1, .results-heading h1')).toHaveText(words[0]);
    const infoButton = page.locator('.poll-translation-info');
    await expect(page.locator('.poll-translation-notice')).toBeHidden();
    await infoButton.click();
    await expect(infoButton).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.poll-translation-notice')).toBeVisible();
    await infoButton.press('Escape');
    await expect(page.locator('.poll-translation-notice')).toBeHidden();
    await expect(page.locator('.voting-title p')).toHaveText(words[1]);
    const currentOption = page.locator('.carousel-slide[aria-hidden="false"] .text-option-content strong');
    await expect(currentOption).toHaveText(words[2]);
    await page.locator('.carousel-arrow-next').click();
    await expect(currentOption).toHaveText(words[3]);
    await page.locator('.poll-translation-toggle').click();
    await expect(page.locator('.voting-title h1, .results-heading h1')).toHaveText('週末の予定');
    await expect(currentOption).toHaveText('커피');
    await page.locator('.poll-translation-toggle').click();
    await expect(page.locator('.voting-title h1, .results-heading h1')).toHaveText(words[0]);
    expect(state.translationCalls).toBe(1); expect(state.targets).toEqual([target]);
    await page.screenshot({ path: info.outputPath(`translation-${locale}.png`) });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.goto(`/poll/${pollId}/results`);
    await expect(page.locator('.results-heading h1')).toHaveText(words[0]);
    await expect(page.locator('.results-heading p').first()).toHaveText(words[1]);
    await expect(page.locator('.result-option-row strong')).toHaveText([`A ${words[2]}`, `B ${words[3]}`]);
  });
}
test('failure keeps original usable and retry succeeds', async ({ page }) => {
  const state = await setup(page); state.fail = true;
  await page.goto(`/poll/${pollId}`);
  await expect(page.locator('.poll-translation')).toContainText('Translation unavailable');
  await expect(page.locator('.voting-title h1, .results-heading h1')).toHaveText('週末の予定');
  state.fail = false; await page.getByRole('button', { name: 'Retry translation' }).click();
  await expect(page.locator('.voting-title h1, .results-heading h1')).toHaveText('Weekend plans');
});
test('incomplete provider response keeps original content', async ({ page }) => {
  const state = await setup(page); state.incomplete = true;
  await page.goto(`/poll/${pollId}`);
  await expect(page.locator('.poll-translation')).toContainText('Translation unavailable');
  await expect(page.locator('.voting-title h1, .results-heading h1')).toHaveText('週末の予定');
});
test('translated voting submits original option ID and results reuse translation', async ({ page }) => {
  const state = await setup(page, { accountId: '10000000-0000-4000-8000-000000000002' });
  await page.goto(`/poll/${pollId}`);
  await expect(page.locator('.voting-title h1, .results-heading h1')).toHaveText('Weekend plans');
  await page.locator('.vote-cup-confirm').click();
  await page.locator('.vote-cup-submit').click();
  await expect(page).toHaveURL(/\/results(?:\?|$)/);
  await expect(page.locator('.voting-title h1, .results-heading h1')).toHaveText('Weekend plans');
  await expect(page.locator('.result-option-row strong').first()).toContainText('Take a walk');
  expect(state.calls.find(c => c.name === 'submit_ballot').body.p_ranking).toEqual([optionA]);
  expect(state.calls.filter(c => c.name === 'save_poll')).toHaveLength(0);
  expect(state.translationCalls).toBe(1);
});
test('card translation toggle does not navigate and source edits invalidate cache', async ({ page }, info) => {
  const state = await setup(page);
  await page.goto('/');
  await expect(page.locator('.my-poll-card h3').first()).toHaveText('Weekend plans');
  const card = page.locator('.my-poll-card:visible').first();
  await expect(card.locator('.poll-translation-notice')).toBeHidden();
  expect((await card.locator('.poll-translation-toggle').boundingBox()).height).toBeLessThan(32);
  await card.screenshot({ path: info.outputPath('translation-card-compact.png'), style: '.bottom-nav { visibility: hidden; }' });
  await card.locator('.poll-translation-info').click();
  await expect(card.locator('.poll-translation-notice')).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await card.screenshot({ path: info.outputPath('translation-card-notice.png'), style: '.bottom-nav { visibility: hidden; }' });
  await card.locator('.poll-translation-info').click();
  await page.locator('.poll-translation-toggle').first().click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.my-poll-card h3').first()).toHaveText('週末の予定');
  state.polls[0].title = '新しい質問';
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('.my-poll-card h3').first()).toHaveText('Updated question');
  expect(state.translationCalls).toBe(2);
});

for (const width of [320, 390]) {
  test(`translation below the deadline keeps equal spacing and opens its notice within the card at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    const state = await setup(page, { locale: 'ko-KR' });
    state.translations = { '週末の予定': '어느 쪽을 선택하는 게 좋을까요?', '散步': '취침 시간이 다가온다', '커피': '늦게까지 일하기' };
    await page.goto('/');
    const card = page.locator('#home-square-panel .my-poll-card');
    const toggle = card.getByRole('button', { name: '원문 보기' });
    const alert = card.locator('.poll-translation-info');
    const circle = alert.locator('span');
    const notice = card.locator('.poll-translation-notice');
    const status = card.locator('.my-poll-ticket-status');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveText('원문 보기');
    await expect(toggle).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(toggle).toHaveCSS('border-top-width', '0px');
    await expect(notice).toBeHidden();
    await card.screenshot({ path: info.outputPath('reference-closed.png'), style: '.bottom-nav { visibility: hidden; }' });
    const statusBefore = await status.boundingBox();
    const cardBefore = await card.boundingBox();
    const text = await toggle.boundingBox();
    const icon = await circle.boundingBox();
    const textGaps = await card.evaluate(element => {
      const title = element.querySelector('.my-poll-ticket-main h3').getBoundingClientRect();
      const toggle = element.querySelector('.poll-translation-toggle');
      const row = toggle.getBoundingClientRect();
      const style = getComputedStyle(toggle);
      const status = element.querySelector('.my-poll-ticket-status').getBoundingClientRect();
      const deadline = element.querySelector('.my-poll-deadline').getBoundingClientRect();
      return [status.top - title.bottom, deadline.top - status.bottom,
        row.top + parseFloat(style.paddingTop) - deadline.bottom];
    });
    expect(textGaps).toEqual([5, 5, 5]);
    expect(Math.abs(text.y + text.height / 2 - icon.y - icon.height / 2)).toBeLessThan(1);
    expect(icon.width).toBe(12);
    expect(icon.height).toBe(12);
    expect(icon.x - (text.x + text.width)).toBeCloseTo(12, 0);
    await alert.click();
    await expect(notice).toBeVisible();
    await expect(notice).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const bubble = await notice.boundingBox();
    const iconAfter = await circle.boundingBox();
    const cardAfter = await card.boundingBox();
    const statusAfter = await status.boundingBox();
    const iconCenter = iconAfter.x + iconAfter.width / 2;
    expect(bubble.width).toBe(width === 320 ? 104 : 120);
    expect(bubble.height % 4).toBe(0);
    expect(bubble.y + bubble.height).toBeLessThan(iconAfter.y);
    expect(bubble.y).toBeGreaterThan(cardAfter.y + 8);
    expect(bubble.x).toBeLessThan(iconCenter);
    expect(bubble.x + bubble.width).toBeGreaterThan(iconCenter);
    expect(bubble.x + bubble.width).toBeLessThan(cardAfter.x + cardAfter.width - 8);
    expect(statusAfter.y - cardAfter.y).toBeCloseTo(statusBefore.y - cardBefore.y);
    expect(cardAfter.height).toBeCloseTo(cardBefore.height);
    await card.screenshot({ path: info.outputPath('reference-open.png'), style: '.bottom-nav { visibility: hidden; }' });
  });
}

test('translation pending does not block viewing or selecting an option', async ({ page }) => {
  const state = await setup(page, { accountId: '10000000-0000-4000-8000-000000000002' }); state.delay = 2500;
  await page.goto(`/poll/${pollId}`);
  await expect(page.locator('.poll-translation')).toContainText('Translating');
  await expect(page.locator('.voting-title h1, .results-heading h1')).toHaveText('週末の予定');
  await page.locator('.vote-cup-confirm').click();
  await expect(page.locator('.vote-cup-submit')).toBeEnabled();
  await expect(page.locator('.voting-title h1, .results-heading h1')).toHaveText('Weekend plans');
  await expect(page.locator('.vote-cup-confirm')).toHaveAttribute('aria-pressed', 'true');
});
test('owner sees original results and edits original fields without translation', async ({ page }) => {
  const state = await setup(page, { accountId: owner });
  await page.goto(`/poll/${pollId}/results`);
  await expect(page.locator('.results-heading h1')).toHaveText('週末の予定');
  await expect(page.locator('.poll-translation')).toHaveCount(0);
  await page.goto(`/create?id=${pollId}`);
  await expect(page.locator('#poll-title')).toHaveValue('週末の予定');
  expect(state.calls.filter(c => c.name === 'save_poll')).toHaveLength(0);
  expect(state.translationCalls).toBe(0);
});
for (const locale of ['zh-CN', 'en-US', 'ko-KR']) {
  test(`homepage translates others but preserves own poll with ${locale}`, async ({ page }) => {
    const state = await setup(page, { locale, accountId: owner });
    const otherId = '20000000-0000-4000-8000-000000000099';
    state.polls.push({ ...state.polls[0], id: otherId, owner_id: '10000000-0000-4000-8000-000000000099' });
    await page.goto('/');
    const headings = page.locator('.my-poll-card:visible h3');
    const expected = locale === 'zh-CN' ? '周末计划' : locale === 'ko-KR' ? '주말 계획' : 'Weekend plans';
    await expect(headings).toHaveText(['週末の予定', expected]);
    await expect(page.locator('.my-poll-card').first().locator('.poll-translation')).toHaveCount(0);
    expect(state.translationCalls).toBe(1);
    await page.waitForTimeout(200);
    expect(state.translationCalls).toBe(1);
  });
}
test('changing user language changes target and does not reuse another language cache', async ({ page }) => {
  const state = await setup(page);
  await page.goto('/');
  await expect(page.locator('.my-poll-card h3').first()).toHaveText('Weekend plans');
  await page.goto('/settings/preferences');
  await page.getByRole('button', { name: 'Language · English' }).click();
  await page.getByRole('group', { name: 'Language', exact: true }).getByRole('button', { name: '中文（简体）' }).click();
  await page.goto('/');
  await expect(page.locator('.my-poll-card h3').first()).toHaveText('周末计划');
  expect(state.targets).toEqual(['en', 'zh-CN']);
});
test('empty translation falls back to original', async ({ page }) => {
  const state = await setup(page); state.empty = true;
  await page.goto(`/poll/${pollId}`);
  await expect(page.locator('.poll-translation')).toContainText('Translation unavailable');
  await expect(page.locator('.voting-title h1')).toHaveText('週末の予定');
});

test('duplicate text and blank descriptions preserve every option', async ({ page }) => {
  const state = await setup(page);
  state.polls[0].description = '';
  state.polls[0].poll_options[1].label = '散步';
  await page.goto(`/poll/${pollId}`);
  await expect(page.locator('.voting-title h1')).toHaveText('Weekend plans');
  const activeOption = page.locator('.carousel-slide[aria-hidden="false"] .text-option-content strong');
  await expect(activeOption).toHaveText('Take a walk');
  await page.locator('.carousel-arrow-next').click();
  await expect(page.locator('.carousel-count')).toHaveText('2/2');
  await expect(activeOption).toHaveText('Take a walk');
  expect(state.translationCalls).toBe(1);
});

test('participated closed polls in recent keep translation available', async ({ page }) => {
  const accountId = '10000000-0000-4000-8000-000000000002';
  const state = await setup(page, { accountId });
  state.polls[0].status = 'closed';
  state.votes = [{ id: 'vote', poll_id: pollId, voter_id: accountId, ranking: [optionA], created_at: '2026-11-29T00:00:00Z' }];
  await page.goto('/');
  await page.locator('#home-recent-tab').click();
  await expect(page.locator('#home-recent-panel .my-poll-card h3')).toHaveText('Weekend plans');
  await page.locator('#home-recent-panel .my-poll-card h3').click();
  await expect(page.locator('.results-heading h1')).toHaveText('Weekend plans');
  expect(state.translationCalls).toBe(1);
});

test('timeout preserves original and retry remains available', async ({ page }) => {
  await setup(page);
  await page.clock.install();
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let requested = false;
  await page.route('https://edge.microsoft.com/translate/translatetext?**', async route => {
    requested = true;
    await pending;
    await route.abort();
  });
  try {
    await page.goto(`/poll/${pollId}`);
    await expect.poll(() => requested).toBe(true);
    await page.clock.fastForward(23000);
    await expect(page.locator('.poll-translation')).toContainText('Translation unavailable');
    await expect(page.locator('.voting-title h1')).toHaveText('週末の予定');
    await expect(page.getByRole('button', { name: 'Retry translation' })).toBeEnabled();
  } finally { release(); }
});

for (const [locale, texts] of [
  ['en-US', ['What should we do this weekend?', 'Choose your favorite activity for this weekend.', 'Take a walk', 'Coffee']],
  ['zh-CN', ['周末吃什么', '请选择你喜欢的早餐', '包子', '咖啡']],
  ['ko-KR', ['주말에 무엇을 먹을까요?', '좋아하는 아침 식사를 골라 주세요', '산책', '커피']],
]) {
  test(`same-language poll stays original without network requests in ${locale}`, async ({ page }) => {
    const state = await setup(page, { locale });
    state.polls[0].title = texts[0]; state.polls[0].description = texts[1];
    state.polls[0].poll_options.forEach((option, i) => { option.label = texts[i + 2]; });
    await page.goto('/');
    await expect(page.locator('.my-poll-card:visible h3').first()).toHaveText(texts[0]);
    await expect(page.locator('.poll-translation')).toHaveCount(0);
    await page.goto(`/poll/${pollId}`);
    await expect(page.locator('.voting-title h1')).toHaveText(texts[0]);
    await expect(page.locator('.poll-translation')).toHaveCount(0);
    await page.goto(`/poll/${pollId}/results`);
    await expect(page.locator('.results-heading h1')).toHaveText(texts[0]);
    await expect(page.locator('.poll-translation')).toHaveCount(0);
    expect(state.translationCalls).toBe(0);
    // Content changes must invalidate the skipped result, too.
    state.polls[0].description = locale === 'en-US' ? '请选择你喜欢的早餐' : 'What do you prefer?';
    const translatedDescription = { 'en-US': 'Choose your favorite breakfast.', 'zh-CN': '你更喜欢什么？', 'ko-KR': '무엇을 선호하나요?' };
    state.translations = { [state.polls[0].description]: translatedDescription[locale] };
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.locator('.poll-translation-toggle')).toBeVisible();
    expect(state.translationCalls).toBe(1);
  });
}

test('English heading does not suppress a reliably detected Spanish description', async ({ page }) => {
  const state = await setup(page);
  state.polls[0].title = 'What should we do this weekend?';
  state.polls[0].description = 'Elige tu actividad favorita para este fin de semana.';
  state.polls[0].poll_options[0].label = 'Take a walk';
  state.polls[0].poll_options[1].label = 'Coffee';
  state.translations = { [state.polls[0].description]: 'Choose your favorite activity for this weekend.' };
  await page.goto(`/poll/${pollId}`);
  await expect(page.locator('.poll-translation-toggle')).toBeVisible();
  expect(state.translationCalls).toBe(1);
});

test('short Chinese poll without a description skips translation on the square', async ({ page }) => {
  const state = await setup(page, { locale: 'zh-CN' });
  state.polls[0].title = '午餐吃什么';
  state.polls[0].description = '';
  state.polls[0].poll_options[0].label = '包子';
  state.polls[0].poll_options[1].label = '咖啡';
  await page.goto('/');
  const card = page.locator('#home-square-panel .my-poll-card');
  await expect(card.locator('h3')).toHaveText('午餐吃什么');
  await expect(card.locator('.poll-translation')).toHaveCount(0);
  expect(state.translationCalls).toBe(0);
});

test('unchanged Chinese translation hides controls even when a brand name triggers a request', async ({ page }) => {
  const state = await setup(page, { locale: 'zh-CN' });
  state.polls[0].title = '早上吃什么';
  state.polls[0].description = '';
  state.polls[0].poll_options[0].label = "McDonald's";
  state.polls[0].poll_options[1].label = '包子铺';
  await page.goto('/');
  const card = page.locator('#home-square-panel .my-poll-card');
  await expect(card.locator('h3')).toHaveText('早上吃什么');
  await expect.poll(() => state.translationCalls).toBe(1);
  await expect(card.locator('.poll-translation')).toHaveCount(0);
});
