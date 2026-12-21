import { useLocale } from "../../../i18n/LocaleProvider";
import { LanguageSelect } from "../../../i18n/LanguageSelect";
import type { MessageKey } from "../../../i18n/catalog";
import { useAccount } from "../../auth/components/AccountProvider";
import { clearParticipant } from "../../auth/utils/participant";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PageShell } from "../../../components/layout/PageShell";
import { signOut } from "../../auth/services/auth";
import { useUserSettings } from "../hooks/useUserSettings";
import { Modal } from "../../../components/ui/Modal";
import { AppIcon } from "../../../components/ui/AppIcon";
import { nativeApp } from "../../../lib/nativeApp";
import { isIosApp } from "../../../lib/platform";
import { readLocalJson, writeLocalJson } from "../../../lib/storage/localStorage";
import packageJson from "../../../../package.json";
import type { Locale } from "../../../i18n/locale";

interface ChangelogEntry {
  version: string;
  text: Record<Locale, string>;
}

function isChangelogEntries(value: unknown): value is ChangelogEntry[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  return value.every((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const record = entry as Record<string, unknown>;
    const text = record.text;
    if (typeof record.version !== "string" || !text || typeof text !== "object") return false;
    const localized = text as Record<string, unknown>;
    return ["en-US", "zh-CN", "ko-KR"].every((locale) => typeof localized[locale] === "string");
  });
}


const NOTIFICATIONS_ENABLED_KEY = "bothpls:notifications-enabled:v1";

export function SettingsPreferencesPage() {
  const { t, locale } = useLocale();
  const { error } = useUserSettings();
  const navigate = useNavigate();
  const { user } = useAccount();
  const [feedback, setFeedback] = useState<MessageKey | "">("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [version, setVersion] = useState(packageJson.version);
  const [nativeVersion, setNativeVersion] = useState("");
  const [changelogEntries, setChangelogEntries] = useState<ChangelogEntry[] | null>(null);
  const [notificationsEnabled, setNotificationsEnabled] = useState(() =>
    readLocalJson(NOTIFICATIONS_ENABLED_KEY, true, (value): value is boolean => typeof value === "boolean"));
  const [updatingNotifications, setUpdatingNotifications] = useState(false);


  useEffect(() => {
    let active = true;
    void fetch(`${import.meta.env.BASE_URL}changelog.json`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Changelog request failed with status ${response.status}.`);
        const payload: unknown = await response.json();
        const entries = payload && typeof payload === "object"
          ? (payload as Record<string, unknown>)[isIosApp ? "iosEntries" : "entries"]
          : null;
        if (!isChangelogEntries(entries)) {
          throw new Error("Changelog data is invalid.");
        }
        if (active) {
          setChangelogEntries(entries);
          if (!isIosApp) setVersion(entries[0].version);
        }
      })
      .catch((cause: unknown) => {
        console.error("Could not load changelog.", cause);
        if (active) setChangelogEntries(null);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!isIosApp) return;
    let active = true;
    void nativeApp.getVersion().then(({ version, build }) => {
      if (active) setNativeVersion(`${version} (${build})`);
    }).catch((cause) => console.error("BothPls: could not read the installed iOS version.", cause));
    return () => { active = false; };
  }, []);

  const clearLocalData = () => {
    Object.keys(window.localStorage).filter((key) => key.startsWith("bothpls:")).forEach((key) => window.localStorage.removeItem(key));
    clearParticipant();
    setConfirmClear(false);
    navigate("/", { replace: true });
  };

  const toggleNotifications = async () => {
    if (updatingNotifications) return;
    const enabled = !notificationsEnabled;
    setFeedback("");
    setUpdatingNotifications(true);
    try {
      const result = await nativeApp.updateNotifications({ enabled });
      writeLocalJson(NOTIFICATIONS_ENABLED_KEY, enabled);
      setNotificationsEnabled(enabled);
      if (enabled && result?.authorized === false) setFeedback("settings.notificationsSystemOff");
    } catch {
      setFeedback("settings.notificationsUpdateFailed");
    } finally {
      setUpdatingNotifications(false);
    }
  };

  const openPermissions = async () => {
    setFeedback("");
    try {
      await nativeApp.openSettings();
    } catch {
      setFeedback("settings.permissionsFailed");
    }
  };

  const handleSignOut = async () => {
    setFeedback("");
    setLoggingOut(true);
    try {
      if (user) {
        const { error: signOutError } = await signOut();
        if (signOutError) throw signOutError;
      }
      clearParticipant();
      navigate("/", { replace: true });
    } catch (cause) {
      console.error("BothPls: could not sign out.", cause);
      setFeedback("settings.signOutFailed");
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <PageShell className="settings-shell" title={t("settings.title")} showHeaderTitle backTo="/settings" showNavigation={false}>
      <div className="settings-v2 settings-preferences">
        <section className="settings-group" aria-label={t("settings.account")}>
          {user && (
            <div className="settings-block">
              <button className="settings-row" type="button" onClick={() => navigate("/edit-profile?from=settings")}>
                <span className="settings-row-label">{t("settings.profile")}</span>
                <span className="settings-chevron"><AppIcon name="chevronRight" size={18} inheritColor /></span>
              </button>
              <Link className="settings-row" to="/settings/security">
                <span className="settings-row-label">{t("auth.security")}</span>
                <span className="settings-chevron"><AppIcon name="chevronRight" size={18} inheritColor /></span>
              </Link>
            </div>
          )}
          {!user &&
            <Link className="settings-row" to="/auth?returnTo=%2Fsettings%2Fpreferences">{t("auth.loginRegister")}</Link>}
        </section>

        <section className="settings-group" aria-label={t("settings.general")}>
          <div className="settings-row settings-row-select">
            <span className="settings-row-label">{t("app.language")}</span>
            <LanguageSelect />
          </div>
          {!user && <button className="settings-row settings-row-danger" type="button" onClick={() => setConfirmClear(true)}>
            <span className="settings-row-label">{t("settings.clearLocal")}</span>
          </button>}
          {isIosApp && (
            <>
              <button className="settings-row" type="button" onClick={() => void openPermissions()}>
                <span className="settings-row-label">{t("settings.permissions")}</span>
                <span className="settings-chevron"><AppIcon name="chevronRight" size={18} inheritColor /></span>
              </button>
              <button className="settings-row" type="button" role="switch" aria-checked={notificationsEnabled}
                disabled={updatingNotifications} onClick={() => void toggleNotifications()}>
                <span className="settings-row-label">{t("settings.notificationManagement")}</span>
                <span className="settings-switch" aria-hidden="true" />
              </button>
            </>
          )}
        </section>

        <section className="settings-group" aria-label={t("settings.about")}>
          <Link className="settings-row" to="/settings/guide">
            <span className="settings-row-label">{t("settings.guide")}</span>
            <span className="settings-chevron"><AppIcon name="chevronRight" size={18} inheritColor /></span>
          </Link>
          {isIosApp && (
            <Link className="settings-row" to="/settings/feedback">
              <span className="settings-row-label">{t("feedback.title")}</span>
              <span className="settings-chevron"><AppIcon name="chevronRight" size={18} inheritColor /></span>
            </Link>
          )}
          <div className="settings-row settings-row-static">
            <span className="settings-row-label">{t("settings.version")}</span>
            <span className="settings-version">{isIosApp ? nativeVersion || "—" : version}</span>
          </div>
          {changelogEntries && <>
            <button className="settings-row" type="button" aria-expanded={changelogOpen} aria-controls="settings-changelog" onClick={() => setChangelogOpen((open) => !open)}>
              <span className="settings-row-label">{t("settings.changelog")}</span>
              <span className="settings-chevron"><AppIcon name={changelogOpen ? "chevronUp" : "chevronDown"} size={18} inheritColor /></span>
            </button>
            {changelogOpen && <div className="settings-changelog" id="settings-changelog">
              {changelogEntries.map((entry, index) => <div className="settings-changelog-version" key={entry.version}>
                <strong>{entry.version === "current-ios" ? nativeVersion || t("settings.version") : entry.version}</strong>
                {index === 0 && <span>{t("settings.changelog.latest")}</span>}
                <p>{entry.text[locale]}</p>
              </div>)}
            </div>}
          </>}
        </section>

        {error && <p className="settings-feedback" role="alert">{t("settings.loadFailed")}</p>}
        {feedback && <p className="settings-feedback" role="status">{t(feedback)}</p>}
        {user && <button className="logout-button" type="button" onClick={() => void handleSignOut()} disabled={loggingOut}>{loggingOut ? t("settings.signingOut") : t("settings.logout")}</button>}
      </div>
      {confirmClear && <Modal className="settings-confirmation" title={t("settings.clearLocal")} showSparkle={false} showCloseButton={false} onClose={() => setConfirmClear(false)} actions={<><button className="button-soft" type="button" onClick={() => setConfirmClear(false)}>{t("settings.cancel")}</button><button className="danger-button" type="button" onClick={clearLocalData}>{t("settings.confirm")}</button></>}><p>{t("settings.clearConfirm")}</p></Modal>}
    </PageShell>
  );
}
