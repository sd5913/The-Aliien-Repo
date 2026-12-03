export const languageNames = {
  "zh-CN": "中文（简体）",
  "en-US": "English",
  "ko-KR": "한국어",
} as const;

export type Locale = keyof typeof languageNames;
export type LocalePreference = Locale | "system";
export const languages = Object.keys(languageNames) as Locale[];
export const defaultLocale: Locale = "zh-CN";
export const localeStorageKey = "bothpls:locale";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(languageNames, value);
}

export function localePreference(value: string | null, isIosApp: boolean): LocalePreference {
  if (value === "en") return "en-US";
  if (isLocale(value)) return value;
  return isIosApp ? "system" : defaultLocale;
}

export function readLocalePreference(isIosApp: boolean): LocalePreference {
  let value = null;
  try {
    value = window.localStorage.getItem(localeStorageKey);
  } catch {
    // The switch still works for this session if browser storage is unavailable.
  }
  return localePreference(value, isIosApp);
}

export function iosLocale(localization?: string): Locale {
  // These are bundle localizations, already negotiated by iOS for this app.
  switch (localization) {
    case "zh-Hans":
    case "zh-CN":
      return "zh-CN";
    case "ko":
    case "ko-KR":
      return "ko-KR";
    default:
      return "en-US";
  }
}

declare global {
  interface Window {
    bothPlsBundleLocalization?: string;
  }
}
