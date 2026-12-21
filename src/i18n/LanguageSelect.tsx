import { ChoiceDropdown } from "../components/ui/ChoiceDropdown";
import { useLocale } from "./LocaleProvider";
import { languageNames } from "./locale";

export function LanguageSelect() {
  const { locale, preference, setPreference, languageOptions, t } = useLocale();
  return <ChoiceDropdown label={t("app.language")} value={preference} display={languageNames[locale]}
    lang={locale} options={languageOptions} onChange={setPreference} />;
}
