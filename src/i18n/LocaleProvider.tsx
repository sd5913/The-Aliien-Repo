import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { formatNumber, translate, type MessageKey, type MessageValues } from "./catalog";
import { isIosApp } from "../lib/platform";
import { browserLocale, iosLocale, languageNames, languages, localeStorageKey, readLocalePreference, type Locale, type LocalePreference } from "./locale";

function createLocalization(locale: Locale) {
  const plurals = new Intl.PluralRules(locale);
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
  const t = (key: MessageKey, values?: MessageValues) => translate(locale, key, values);
  return {
    locale,
    t,
    number: (value: number) => formatNumber(locale, value),
    percent: (ratio: number) => percent.format(ratio),
    votes: (count: number) => t(plurals.select(count) === "one" ? "poll.countOne" : "poll.count", { count }),
    participants: (count: number) => t(plurals.select(count) === "one" ? "vote.person" : "vote.people", { count }),
  };
}

type LanguageOption = { value: LocalePreference; label: string; lang: Locale };
type Localization = ReturnType<typeof createLocalization> & {
  preference: LocalePreference;
  setPreference: (value: LocalePreference) => void;
  languageOptions: LanguageOption[];
};
const LocaleContext = createContext<Localization | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState(() => readLocalePreference(isIosApp));
  const [system, setSystem] = useState(() => isIosApp ? iosLocale(window.bothPlsBundleLocalization) : browserLocale(navigator.languages));
  useLayoutEffect(() => {
    if (isIosApp) return;
    const changed = () => setSystem(browserLocale(navigator.languages));
    window.addEventListener("languagechange", changed);
    return () => window.removeEventListener("languagechange", changed);
  }, []);
  const locale = preference === "system" ? system : preference;
  const messages = useMemo(() => createLocalization(locale), [locale]);
  const localization = useMemo(() => {
    const languageOptions: LanguageOption[] = languages.map(value => ({ value, label: languageNames[value], lang: value }));
    languageOptions.unshift({ value: "system", label: messages.t(isIosApp ? "app.followIPhoneLanguage" : "app.browser"), lang: messages.locale });
    return { ...messages, preference, setPreference, languageOptions };
  }, [messages, preference]);

  useLayoutEffect(() => {
    document.documentElement.lang = locale;
    document.title = messages.t("app.title");
    document.querySelector('meta[name="description"]')?.setAttribute("content", messages.t("app.description"));
  }, [locale, messages]);

  useLayoutEffect(() => {
    try {
      if (preference === "system") window.localStorage.removeItem(localeStorageKey);
      else window.localStorage.setItem(localeStorageKey, preference);
    } catch {
      // The current language remains selected until the page is reloaded.
    }
  }, [preference]);

  return <LocaleContext.Provider value={localization}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const localization = useContext(LocaleContext);
  if (!localization) throw new Error("Missing LocaleProvider");
  return localization;
}
