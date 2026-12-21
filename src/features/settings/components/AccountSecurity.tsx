import { useState } from "react";
import type { User, UserIdentity } from "@supabase/supabase-js";
import { useLocale } from "../../../i18n/LocaleProvider";
import type { MessageKey } from "../../../i18n/catalog";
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
        options: { redirectTo: authCallbackUrl("/settings/preferences", publicAppOrigin), skipBrowserRedirect: isIosApp },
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

  return <div className="settings-block">
    <div className="settings-row settings-row-head">{t("auth.security")}</div>
    {(Object.keys(providers) as Provider[]).map(provider => {
      const identity = identities.find(item => item.provider === provider);
      const locked = identity && (!email || identities.length < 2);
      return <button type="button" className="settings-row" key={provider} disabled={busy || locked}
        onClick={() => { setFeedback(""); if (identity) setAction(identity); else void link(provider); }}>
        <span className="settings-row-label">{providers[provider]}</span>
        <span className="settings-pill">{t(identity ? "auth.unlink" : "auth.link")}</span>
      </button>;
    })}
    {identities.length === 1 && identities[0].provider !== "email" && <small>{t("auth.last")}</small>}
    {email && <>
      <button className="settings-row" onClick={() => { setFeedback(""); setAction("password"); }}>{t("auth.chooseNewPassword")}</button>
      <button className="settings-row" onClick={() => { setFeedback(""); setAction("remove"); }}>{t("auth.remove")}</button>
    </>}
    {!action && feedback && <p role="status">{t(feedback)}</p>}
    {action && <Modal title={action === "password" ? t("auth.chooseNewPassword") : action === "remove" ? t("auth.remove") : t("auth.unlink") + " " + action.provider}
      onClose={() => { if (!busy) close(); }} actions={<>
        <button className="button-soft" disabled={busy} onClick={close}>{t("common.cancel")}</button>
        <button className="purple-button" disabled={busy || (sent && code.length !== 6)} onClick={() => void confirm()}>{t("settings.confirm")}</button>
      </>}>
      {action === "password" && !sent && <>
        <input className="text-input" type="password" autoComplete="new-password" aria-label={t("auth.password")} placeholder={t("auth.passwordHint")} value={password} onChange={e => setPassword(e.target.value)} />
        <input className="text-input" type="password" autoComplete="new-password" aria-label={t("auth.confirmPassword")} placeholder={t("auth.confirmPassword")} value={confirmation} onChange={e => setConfirmation(e.target.value)} />
      </>}
      <p>{t(sent ? "auth.codeSent" : "auth.recheck")}</p>
      {sent && <input className="text-input" inputMode="numeric" autoComplete="one-time-code" aria-label={t("auth.emailCode")} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0,6))} />}
      {feedback && <p role="alert">{t(feedback)}</p>}
    </Modal>}
  </div>;
}
