import { useState, type ReactNode } from "react";
import { useLocale } from "../../i18n/LocaleProvider";
import { nativeApp } from "../../lib/nativeApp";
import { OnboardingGuide } from "./OnboardingGuide";

export function IosStartup({ children, openRegistration }: {
  children: ReactNode;
  openRegistration: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [showOnboarding, setShowOnboarding] = useState(() => window.bothPlsNeedsOnboarding === true);
  const [completing, setCompleting] = useState(false);

  async function complete() {
    if (completing) return;
    setCompleting(true);
    await nativeApp.completeOnboarding().catch(() => {});
    await openRegistration();
    setShowOnboarding(false);
  }

  return showOnboarding ? (
    <main className="ios-onboarding" aria-label={t("onboarding.title")}>
      <OnboardingGuide onComplete={complete} completing={completing} />
    </main>
  ) : children;
}
