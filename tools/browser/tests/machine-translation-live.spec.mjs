import { test, expect } from '@playwright/test';
import { mockApp, pollId } from './fixtures.mjs';

// Explicit opt-in: sends only these synthetic texts to the real provider.
test.skip(process.env.TRANSLATION_LIVE !== '1', 'Set TRANSLATION_LIVE=1 to check the real translation service.');
for (const [locale, target] of [['zh-CN', 'zh-Hans'], ['en-US', 'en'], ['ko-KR', 'ko']]) {
  test(`real provider translates mixed-language poll with ${locale} UI`, async ({ page }, info) => {
    const state = await mockApp(page, { accountId: null });
    const originals = ['週末の予定', '¿Qué prefieres?', '散步', '커피'];
    state.polls[0].title = originals[0];
    state.polls[0].description = originals[1];
    state.polls[0].poll_options.forEach((option, i) => { option.label = originals[i + 2]; });
    await page.addInitScript(locale => localStorage.setItem('bothpls:locale', locale), locale);
    await page.route('https://edge.microsoft.com/translate/translatetext?**', route => route.continue());
    const response = page.waitForResponse(r => r.url().startsWith('https://edge.microsoft.com/translate/translatetext?') && r.request().method() === 'POST');
    await page.goto(`/poll/${pollId}`);
    const result = await response;
    expect(result.status()).toBe(200);
    const data = await result.json();
    expect(data).toHaveLength(4);
    const texts = data.map(item => {
      expect(item.translations[0].to).toBe(target);
      expect(item.translations[0].text.trim()).not.toBe('');
      return item.translations[0].text;
    });
    expect(texts[0]).not.toBe(originals[0]);
    expect(texts[1]).not.toBe(originals[1]);
    await expect(page.locator('.voting-title h1')).toHaveText(texts[0]);
    await expect(page.locator('.voting-title p')).toHaveText(texts[1]);
    await expect(page.locator('.text-option-content strong')).toHaveText(texts[2]);
    await page.locator('.carousel-arrow-next').click();
    await expect(page.locator('.text-option-content strong')).toHaveText(texts[3]);
    await page.locator('.poll-translation-toggle').click();
    await expect(page.locator('.voting-title h1')).toHaveText(originals[0]);
    await info.attach('real-provider-translations', { body: JSON.stringify({ locale, texts }), contentType: 'application/json' });
  });
}
