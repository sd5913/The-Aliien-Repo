import { PageShell } from "../../../components/layout/PageShell";
import { OnboardingGuide } from "../../onboarding/OnboardingGuide";
import { useLocale } from "../../../i18n/LocaleProvider";

export function UsageGuidePage() {
  const { t } = useLocale();

  return (
    <PageShell className="settings-shell settings-usage-guide" title={t("settings.guide")} showHeaderTitle backTo="/settings/preferences" showNavigation={false}>
      <OnboardingGuide />
    </PageShell>
  );
}
