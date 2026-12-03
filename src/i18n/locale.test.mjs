import assert from "node:assert/strict";
import test from "node:test";
import * as locales from "./locale.ts";

test("fresh or unrecognized preferences follow iOS and default to Chinese on the web", () => {
  for (const saved of [null, "", "unsupported"]) {
    assert.equal(locales.localePreference(saved, true), "system");
    assert.equal(locales.localePreference(saved, false), "zh-CN");
  }
});

test("both platforms honor historical and manual choices, including the old default", () => {
  for (const ios of [true, false]) {
    for (const [saved, expected] of Object.entries({ en: "en-US", "en-US": "en-US", "zh-CN": "zh-CN", "ko-KR": "ko-KR" })) {
      assert.equal(locales.localePreference(saved, ios), expected);
    }
  }
});

test("the effective bundle localization selects the matching catalog or English", () => {
  for (const [native, expected] of [
    ["en", "en-US"], ["zh-Hans", "zh-CN"], ["zh-CN", "zh-CN"], ["ko", "ko-KR"],
    ["ko-KR", "ko-KR"], ["de", "en-US"], ["zh-Hant", "en-US"], ["Base", "en-US"], [undefined, "en-US"],
  ]) assert.equal(locales.iosLocale(native), expected, String(native));
});
