import { useState } from "react";
import type { User, UserIdentity } from "@supabase/supabase-js";
import { useLocale } from "../../../i18n/LocaleProvider";
import type { MessageKey } from "../../../i18n/catalog";
import { Toast } from "../../../components/ui/Toast";
import { Modal } from "../../../components/ui/Modal";
import { supabase } from "../../../lib/supabase/client";
import { authCallbackUrl, verifyEmailCode, updatePassword } from "../../auth/services/auth";
import { isIosApp, publicAppOrigin } from "../../../lib/platform";

const providers = { google: "Google", github: "GitHub", apple: "Apple" } as const;
type Provider = keyof typeof providers;
type Action = "password" | "remove" | UserIdentity;

export function AccountSecurity({ user }: { user: User }) {
  const { t } = useLocale();
  const [action, setAction] = useState<Action | null>(null);
  const [feedback, setFeedback] = useState<MessageKey | "">("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const identities = user.identities ?? [];
  const email = user.email_confirmed_at && user.email;
  const close = () => {
    setAction(null);
    setCode("");
    setPassword("");
    setConfirmation("");
    setSent(false);
    setFeedback("");
  };

  async function link(provider: Provider) {
    setBusy(true);
    setFeedback("");
    try {
      const { data, error } = await supabase.auth.linkIdentity({
        provider,
        options: { redirectTo: authCallbackUrl("/settings/security", publicAppOrigin), skipBrowserRedirect: isIosApp },
      });
      if (error || !data.url) throw error;
      if (isIosApp) window.open(data.url, "_blank", "noopener");
    } catch { setFeedback("auth.linkError"); }
    finally { setBusy(false); }
  }

  async function confirm() {
    if (!action || busy || !email) return;
    if (action === "password") {
      if (!/^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{8,32}$/.test(password)) return setFeedback("auth.passwordInvalid");
      if (password !== confirmation) return setFeedback("auth.passwordMismatch");
    }
    setBusy(true);
    setFeedback("");
    try {
      if (!sent) {
        const result = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
        if (result.error) return setFeedback(result.error.status === 429 ? "auth.rateLimit" : "auth.emailFailed");
        setSent(true);
        return;
      }
      const verified = await verifyEmailCode(email, code);
      if (verified.error || verified.data.user?.id !== user.id) return setFeedback("auth.invalidCode");
      setSent(false);
      setCode("");
      const result = action === "password" ? await updatePassword(password)
        : action === "remove" ? await supabase.rpc("remove_own_password")
        : await supabase.auth.unlinkIdentity(action);
      if (result.error) throw result.error;
      await supabase.auth.refreshSession();
      close();
      setFeedback("auth.done");
    } catch { setFeedback(typeof action === "string" ? "auth.resetFailed" : "auth.linkError"); }
    finally { setBusy(false); }
  }

  return <div>
    <section className="settings-card profile-form" aria-label={t("auth.linkedAccounts")}>
      <h2 className="field-label">{t("auth.linkedAccounts")}</h2>
    {(Object.keys(providers) as Provider[]).map(provider => {
      const identity = identities.find(item => item.provider === provider);
      const locked = identity && (!email || identities.length < 2);
      return <button type="button" className="account-provider-row" key={provider} disabled={busy || locked}
        onClick={() => { setFeedback(""); if (identity) setAction(identity); else void link(provider); }}>
        <span>{providers[provider]}</span>
        <span className="account-provider-action">{t(identity ? "auth.unlink" : "auth.link")}</span>
      </button>;
    })}
    {identities.length === 1 && identities[0].provider !== "email" && <small>{t("auth.last")}</small>}
    </section>
    {email && <section className="settings-card profile-form" aria-label={t("auth.password")}>
      <h2 className="field-label">{t("auth.password")}</h2>
      <button type="button" className="purple-button button-full account-password-submit" disabled={busy} onClick={() => { setFeedback(""); setAction("password"); }}><span>{t("auth.chooseNewPassword")}</span></button>
      <button type="button" className="account-remove-password" disabled={busy} onClick={() => { setFeedback(""); setAction("remove"); }}>{t("auth.remove")}</button>
    </section>}
    {!action && feedback === "auth.done" && <Toast message={t(feedback)} onClose={() => setFeedback("")} />}
    {!action && feedback && feedback !== "auth.done" && <p className="settings-feedback" role="alert">{t(feedback)}</p>}
    {action && <Modal className="account-security-dialog" title={action === "password" ? t("auth.chooseNewPassword") : action === "remove" ? t("auth.remove") : t("auth.unlink") + " " + action.provider}
      onClose={() => { if (!busy) close(); }} actions={<>
        <button className="button-soft" disabled={busy} onClick={close}>{t("common.cancel")}</button>
        <button className="purple-button" disabled={busy || (sent && code.length !== 6)} onClick={() => void confirm()}>{t("settings.confirm")}</button>
      </>}>
      <div className="profile-form account-security-fields">
      {action === "password" && !sent && <>
        <label className="field-label" htmlFor="security-password">{t("auth.password")}</label>
        <input id="security-password" className="text-input" type="password" autoComplete="new-password" placeholder={t("auth.passwordHint")} value={password} onChange={e => setPassword(e.target.value)} />
        <label className="field-label" htmlFor="security-confirm-password">{t("auth.confirmPassword")}</label>
        <input id="security-confirm-password" className="text-input" type="password" autoComplete="new-password" placeholder={t("auth.confirmPassword")} value={confirmation} onChange={e => setConfirmation(e.target.value)} />
      </>}
      <p>{t(sent ? "auth.codeSent" : "auth.recheck")}</p>
      {sent && <input className="text-input" inputMode="numeric" autoComplete="one-time-code" aria-label={t("auth.emailCode")} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0,6))} />}
      {feedback && <p role="alert">{t(feedback)}</p>}
      </div>
    </Modal>}
  </div>;
}
