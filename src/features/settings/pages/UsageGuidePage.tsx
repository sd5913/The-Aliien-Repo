import { PageShell } from "../../../components/layout/PageShell";
import { useLocale } from "../../../i18n/LocaleProvider";

export function UsageGuidePage() {
  const { t } = useLocale();

  return (
    <PageShell className="settings-shell" title={t("settings.guide")} showHeaderTitle backTo="/settings/preferences" showNavigation={false}>
      <p className="settings-guide-placeholder">{t("settings.guide.pending")}</p>
    </PageShell>
  );
}
