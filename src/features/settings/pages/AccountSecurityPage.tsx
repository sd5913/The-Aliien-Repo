import { PageShell } from "../../../components/layout/PageShell";
import { useLocale } from "../../../i18n/LocaleProvider";
import { useAccount } from "../../auth/components/AccountProvider";
import { AccountSecurity } from "../components/AccountSecurity";

export function AccountSecurityPage() {
  const { user } = useAccount();
  const { t } = useLocale();

  return (
    <PageShell className="settings-shell" title={t("auth.security")} showHeaderTitle
      backTo="/settings/preferences" showNavigation={false}>
      {user && <AccountSecurity key={user.id} user={user} />}
    </PageShell>
  );
}
