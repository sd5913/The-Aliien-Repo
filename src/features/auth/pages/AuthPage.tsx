import { recordFlow } from "../../../lib/flowMetrics";
import { setSessionPersistence } from "../../../lib/supabase/client";
import { useLocale } from "../../../i18n/LocaleProvider";
import type { MessageKey } from "../../../i18n/catalog";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../../../lib/supabase/client";
import { useAccount } from "../components/AccountProvider";
import { accountReturnTo } from "../utils/navigation";
import { PageShell } from "../../../components/layout/PageShell";
import { sendEmailCode, sendPasswordRecoveryEmail, signInWithApple, signInWithGitHub, signInWithGoogle, updatePassword, verifyEmailCode } from "../services/auth";
import { AppleWebSignInButton } from "../components/AppleWebSignInButton";
import { authCallbackUrl } from "../services/auth";
import { isIosApp, publicAppOrigin } from "../../../lib/platform";
import { signInWithNativeApple } from "../services/nativeApple";
import { isValidEmail } from "../utils/email";

type AuthMode = "login" | "password" | "reset";
const validPassword = (value: string) => /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{8,32}$/.test(value);

function getAuthErrorKey(message: string, mode: AuthMode): MessageKey {
  const normalized = message.toLowerCase();
  if (/\b550[ -]+5\.1\.1\b|\brecipient address rejected: user unknown\b/.test(normalized)) return "auth.emailUndeliverable";
  if (normalized.includes("email rate limit") || normalized.includes("rate limit")) return "auth.rateLimit";
  if (normalized.includes("email not authorized")) return "auth.emailUnauthorized";
  if (normalized.includes("email") && /invalid|not valid|format/.test(normalized)) return "auth.emailInvalid";
  if (normalized.includes("invalid login credentials")) return "auth.invalidCredentials";
  if (normalized.includes("already registered") || normalized.includes("already been registered")) return "auth.emailRegistered";
  return mode === "reset" ? "auth.resetFailed" : "auth.emailFailed";
}

export function AuthPage() {
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedMode = searchParams.get("mode");
  const mode: AuthMode = requestedMode === "password" || requestedMode === "reset" ? requestedMode : "login";
  const returnTo = accountReturnTo(searchParams.get("returnTo"));
  const { user, loading: accountLoading } = useAccount();
  const [email, setEmail] = useState("");
  const [resendDeadlines, setResendDeadlines] = useState<Record<string, number>>({});
  const resendAt = resendDeadlines[email.trim().toLowerCase()] ?? 0;
  const [remaining, setRemaining] = useState(0);
  const [choosingName, setChoosingName] = useState(false);
  useEffect(() => {
    if (!resendAt) return;
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setRemaining(left);
      if (!left) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [resendAt]);
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [recoveryActive, setRecoveryActive] = useState(() => new URLSearchParams(hash.slice(1)).get("type") === "recovery");
  const [pending, setPending] = useState<"email" | "github" | "google" | "apple" | null>(null);
  const [providerError, setProviderError] = useState<MessageKey | "">(() => {
    const fragment = new URLSearchParams(hash.slice(1));
    return ["error", "error_code", "error_description"].some((key) => searchParams.has(key) || fragment.has(key)) ? "auth.notCompleted" : "";
  });
  const [feedback, setFeedback] = useState<MessageKey | "">("");

  useEffect(() => { if (!accountLoading && user && !pending && !choosingName && !recoveryActive && mode !== "reset") navigate(returnTo, { replace: true }); }, [accountLoading, user, navigate, returnTo, mode, pending, choosingName, recoveryActive]);
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") { setRecoveryActive(true); setFeedback(""); }
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    const restoreAppleButton = (event: PageTransitionEvent) => { if (event.persisted) setPending((current) => current === "apple" ? null : current); };
    window.addEventListener("pageshow", restoreAppleButton);
    return () => window.removeEventListener("pageshow", restoreAppleButton);
  }, []);

  useEffect(() => {
    if (accountLoading || (!user && !providerError) || sessionStorage.getItem("bothpls:login-attempt") !== "oauth") return;
    sessionStorage.removeItem("bothpls:login-attempt");
    recordFlow("login", !!user && !providerError);
  }, [accountLoading, user, providerError]);

  const switchMode = (nextMode: AuthMode) => {
    const nextParams = new URLSearchParams(searchParams);
    if (nextMode === "login") nextParams.delete("mode"); else nextParams.set("mode", nextMode);
    setSearchParams(nextParams); setFeedback(""); setProviderError(""); setPassword(""); setConfirmation("");
    setEmailCode(""); setEmailCodeSent(false);
    if (nextMode !== "reset") setRecoveryActive(false);
  };
  const requestEmailCode = async () => {
    if (pending || Date.now() < resendAt) return;
    const cleanEmail = email.trim();
    if (!cleanEmail) { setFeedback("auth.emailRequired"); return; }
    if (!isValidEmail(cleanEmail)) { setFeedback("auth.emailInvalid"); return; }
    setPending("email"); setFeedback("");
    try {
      const { error } = await sendEmailCode(cleanEmail, true, undefined, rememberMe);
      if (error) throw error;
      setEmailCode("");
      setResendDeadlines(current => ({ ...current, [cleanEmail.toLowerCase()]: Date.now() + 60000 }));
      setRemaining(60);
      setEmailCodeSent(true);
      setFeedback("auth.codeSent");
    } catch (error) {
      setFeedback(getAuthErrorKey(error instanceof Error ? error.message : "", mode));
    } finally {
      setPending(null);
    }
  };
  const saveNickname = async (skip: boolean) => {
    if (pending) return;
    const words = {
      "zh-CN": [["快乐", "勇敢", "害羞", "可爱"], ["水母", "企鹅", "海豚", "小熊"]],
      "ko-KR": [["즐거운", "용감한", "수줍은", "귀여운"], ["해파리", "펭귄", "돌고래", "곰"]],
      "en-US": [["Happy", "Brave", "Shy", "Kind"], ["Jellyfish", "Penguin", "Dolphin", "Bear"]],
    };
    const name = (!skip && nickname.trim()) || words[locale].map(group => group[Math.floor(Math.random() * group.length)]).join(locale === "en-US" ? " " : "");
    if (Array.from(name).length < 2) return setFeedback("auth.nicknameRequired");
    setPending("email");
    try {
      const { error } = await supabase.auth.updateUser({ data: { nickname: name, choose_nickname: false } });
      if (error) throw error;
      setChoosingName(false);
    } catch { setFeedback("auth.notCompleted"); }
    finally { setPending(null); }
  };
  const submit = async (code = emailCode) => {
    if (pending) return;
    setProviderError("");
    const cleanEmail = email.trim();
    if (!recoveryActive && !cleanEmail) return setFeedback("auth.emailRequired");
    if (!recoveryActive && !isValidEmail(cleanEmail)) return setFeedback("auth.emailInvalid");
    if (!recoveryActive && mode === "login" && !emailCodeSent) return requestEmailCode();
    if (!recoveryActive && mode === "login" && code.length !== 6) return setFeedback("auth.codeRequired");
    if (recoveryActive) {
      if (!validPassword(password)) return setFeedback("auth.passwordInvalid");
      if (password !== confirmation) return setFeedback("auth.passwordMismatch");
    }
    setPending("email"); setFeedback("");
    try {
      if (!recoveryActive && mode !== "reset") {
        setSessionPersistence(rememberMe);
        const { data, error } = mode === "password"
          ? await supabase.auth.signInWithPassword({ email: cleanEmail, password })
          : await verifyEmailCode(cleanEmail, code);
        if (error || !data.user) throw error ?? new Error("Invalid credentials");
        recordFlow("login", true);
        if (data.user.user_metadata.choose_nickname) setChoosingName(true);
      } else if (recoveryActive) {
        const result = await updatePassword(password);
        if (result.error) throw result.error;
        setFeedback("auth.passwordUpdated"); setPassword(""); setConfirmation("");
        navigate(returnTo, { replace: true });
      } else {
        const result = await sendPasswordRecoveryEmail(cleanEmail, returnTo);
        if (result.error) throw result.error;
        setFeedback("auth.resetSent");
      }
    } catch (error) {
      if (!recoveryActive && mode !== "reset") recordFlow("login", false);
      if (mode === "login") setEmailCode("");
      const message = error instanceof Error ? error.message : "";
      setFeedback(/token|otp|code/i.test(message) ? "auth.invalidCode" : getAuthErrorKey(message, mode));
    } finally { setPending(null); }
  };
  const submitProvider = async (provider: "github" | "google" | "apple") => {
    if (pending) return;
    setPending(provider); setFeedback(""); setProviderError("");
    try {
      if (isIosApp && provider === "apple") {
        if (await signInWithNativeApple()) recordFlow("login", true);
        setPending(null);
        return;
      }
      const signIn = provider === "github" ? signInWithGitHub : provider === "google" ? signInWithGoogle : signInWithApple;
      sessionStorage.setItem("bothpls:login-attempt", "oauth");
      const { data, error } = await signIn(returnTo);
      if (error || !data.url) throw new Error(`${provider} sign-in did not start`);
    } catch { sessionStorage.removeItem("bothpls:login-attempt"); recordFlow("login", false); setProviderError(`auth.${provider}Failed` as MessageKey); setPending(null); }
  };
  const isPasswordForm = recoveryActive;
  const emailError = feedback === "auth.emailRequired" || feedback === "auth.emailInvalid" || feedback === "auth.emailUndeliverable";
  const heading = recoveryActive ? "auth.chooseNewPassword" : mode === "reset" ? "auth.resetPassword" : mode === "password" ? "auth.withPassword" : "auth.tabs";
  const intro = recoveryActive ? "auth.chooseNewPasswordIntro" : mode === "reset" ? "auth.resetPasswordIntro" : mode === "password" ? "auth.withPassword" : "auth.unified";
  const submitLabel = pending === "email" ? "auth.submitting" : recoveryActive ? "auth.updatePassword" : mode === "reset" ? "auth.sendResetLink" : mode === "password" ? "auth.login" : emailCodeSent ? "auth.verifyCode" : "auth.sendCode";

  if (choosingName) return <PageShell showNavigation={false}><section className="auth-page">
    <h1>{t("common.nickname")}</h1>
    <input className="text-input" aria-label={t("common.nickname")} value={nickname} autoComplete="nickname"
      onChange={event => setNickname(Array.from(event.target.value).slice(0, 20).join(""))} />
    <button className="purple-button button-full" disabled={!!pending} onClick={() => void saveNickname(false)}>{t("common.save")}</button>
    <button className="button-soft" disabled={!!pending} onClick={() => void saveNickname(true)}>{t("auth.skip")}</button>
    {feedback && <p role="alert">{t(feedback)}</p>}
  </section></PageShell>;

  return <PageShell showNavigation={false} headerAction={<Link className="auth-back-home" to="/">{t("auth.browse")}</Link>}><section className="auth-page">
    <span className="eyebrow">WELCOME TO BOTHPLS</span><h1>{t(heading)}</h1><p className="auth-subtitle">{t(intro)}</p>
    <form className="auth-form" onSubmit={event => { event.preventDefault(); void submit(); }}>
      {!recoveryActive && <>
        <label className="field-label" htmlFor="auth-email">{t("common.email")}</label>
        <input id="auth-email" className="text-input" required type="email" maxLength={254} value={email} disabled={pending !== null}
          aria-invalid={emailError || undefined} aria-describedby={`auth-email-hint${emailError ? " auth-email-error" : ""}`}
          onChange={(event) => {
            const nextEmail = event.target.value;
            setEmail(nextEmail);
            if (nextEmail.trim().toLowerCase() !== email.trim().toLowerCase()) {
              setEmailCode("");
              setEmailCodeSent(false);
              setFeedback("");
            }
          }}
          onInvalid={(event) => { event.preventDefault(); setFeedback(email.trim() ? "auth.emailInvalid" : "auth.emailRequired"); event.currentTarget.focus(); }}
          placeholder="name@gmail.com" autoComplete="email" />
        <p id="auth-email-hint" className="auth-email-hint">{t("auth.emailHint")}</p>
        {emailError && <p id="auth-email-error" className="auth-email-error" role="alert">{t(feedback)}</p>}
      </>}
      {mode === "login" && emailCodeSent && <><label className="field-label" htmlFor="auth-email-code">{t("auth.emailCode")}</label><input id="auth-email-code" className="text-input" required inputMode="numeric" autoComplete="one-time-code" value={emailCode} disabled={!!pending} onChange={event => {
        const next = event.target.value.replace(/\D/g, "").slice(0, 6);
        setEmailCode(next);
        if (next.length === 6 && next !== emailCode) void submit(next);
      }} placeholder="123456" /><button className="auth-forgot-password" type="button" disabled={!!pending || remaining > 0} onClick={() => void requestEmailCode()}>{t("auth.resendCode")} {remaining > 0 && remaining + "s"}</button></>}
      {mode === "password" && <><input className="text-input" type="password" required autoComplete="current-password" aria-label={t("auth.password")} value={password} onChange={event => setPassword(event.target.value)} />
        <button type="button" className="auth-forgot-password" onClick={() => switchMode("reset")}>{t("auth.forgotPassword")}</button></>}
      {mode !== "reset" && <label className="auth-remember"><input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} /> <span>{t("auth.rememberMe")}</span></label>}
      {isPasswordForm && <><label className="field-label" htmlFor="auth-password">{t("auth.password")}</label><input id="auth-password" className="text-input" required type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} maxLength={32} placeholder={t("auth.passwordHint")} autoComplete="new-password" /><label className="field-label" htmlFor="auth-confirmation">{t("auth.confirmPassword")}</label><input id="auth-confirmation" className="text-input" required type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} minLength={8} maxLength={32} autoComplete="new-password" /></>}
      <button className="purple-button button-full auth-submit" type="submit" disabled={pending !== null || (mode === "login" && !recoveryActive && !emailCodeSent && resendAt > Date.now())}>{t(submitLabel)}{mode === "login" && !recoveryActive && !emailCodeSent && resendAt > Date.now() && remaining > 0 ? ` (${remaining}s)` : ""}</button>
      {mode === "reset" && !recoveryActive && <p className="auth-mode-prompt"><button type="button" disabled={pending !== null} onClick={() => switchMode("login")}>{t("auth.backToLogin")}</button></p>}
      {mode !== "reset" && <p className="auth-mode-prompt"><button type="button" disabled={!!pending} onClick={() => switchMode(mode === "password" ? "login" : "password")}>{t(mode === "password" ? "auth.withCode" : "auth.withPassword")}</button></p>}
    </form>
    {!isIosApp && mode !== "reset" && <><div className="auth-divider" aria-hidden="true">{t("auth.or")}</div><AppleWebSignInButton busy={pending === "apple"} disabled={pending !== null} onClick={() => void submitProvider("apple")} /><button className="auth-github button-full" type="button" onClick={() => void submitProvider("github")} disabled={pending !== null}>{pending === "github" ? t("auth.githubPending") : t("auth.github")}</button><button className="auth-google button-full" type="button" onClick={() => void submitProvider("google")} disabled={pending !== null}>{pending === "google" ? t("auth.googlePending") : t("auth.google")}</button></>}
    {isIosApp && mode !== "reset" && <>
      <AppleWebSignInButton busy={pending === "apple"} disabled={pending !== null} onClick={() => void submitProvider("apple")} />
      <a className="auth-back-home auth-browser-link" href={authCallbackUrl(returnTo, publicAppOrigin)} target="_blank" rel="noopener noreferrer">{t("auth.iosBrowserLink")}</a>
      <p className="auth-legal">{t("auth.iosBrowserNote")}</p>
    </>}
    {providerError && <p className="auth-feedback" role="alert">{t(providerError)}</p>}{feedback && !emailError && <p className="auth-feedback" role={feedback === "auth.registered" || feedback === "auth.confirmEmail" || feedback === "auth.codeSent" || feedback === "auth.resetSent" || feedback === "auth.passwordUpdated" ? "status" : "alert"}>{t(feedback)}</p>}
    {(mode === "login") ? <p className="auth-legal auth-agreement">{t("auth.legalAgree")} <Link className="auth-agreement-link" to="/terms">{t("auth.terms")}</Link> {t("auth.and")} <Link className="auth-agreement-link" to="/privacy">{t("auth.privacy")}</Link></p> : <p className="auth-legal">{t("auth.legal")}</p>}
  </section></PageShell>;
}
