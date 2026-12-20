import React, { useRef, useState } from "react";
import { useApolloClient, useMutation } from "@apollo/client/react";
import { useRouter } from "next/router";
import CommonLayout from "../../../../components/shop/common-layout";
import LocalLink from "../../../../components/LocalLink";
import { signInWithPasskey, usePasskeys } from "../../../../components/storefront/usePasskeys";
import Icon from "../../../../components/storefront/Icon";
import useStoreText from "../../../../components/storefront/useStoreText";
import useFormReady from "../../../../components/storefront/useFormReady";
import { safeReturnPath } from "../../../../components/storefront/commerce";
import { CUSTOMER_CHANGED } from "../../../../components/storefront/useCustomer";
import { LOGIN_USER } from "../../../../GraphQL/Mutations/authMutations";

export default function Login() {
  const { text, locale } = useStoreText();
  const router = useRouter();
  const ready = useFormReady(router.isReady);
  const client = useApolloClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [login, { loading }] = useMutation(LOGIN_USER);
  const pending = useRef(false);
  const returnTo = safeReturnPath(router.query.returnTo, locale);
  const { available, track } = usePasskeys();
  const [authenticating, setAuthenticating] = useState(false);
  const busy = loading || authenticating;
  const completeLogin = async () => {
    await client.clearStore();
    try { sessionStorage.removeItem("highstyle:delivery"); } catch { /* Storage is optional for cookie-based sessions. */ }
    window.dispatchEvent(new Event(CUSTOMER_CHANGED));
    await router.replace(returnTo);
  };
  const passkeyLogin = async () => {
    if (!ready || pending.current) return;
    pending.current = true;
    setAuthenticating(true);
    setError("");
    track("passkey_start");
    try {
      await signInWithPasskey();
      track("passkey_success");
      await completeLogin();
    } catch {
      track("passkey_error");
      setError(locale === "ar" ? "لم يكتمل الدخول بمفتاح المرور. حاول مجددًا أو استخدم كلمة المرور."
        : "Passkey sign-in did not finish. Retry or use your password.");
    } finally {
      setAuthenticating(false);
      pending.current = false;
    }
  };
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready || pending.current) return;
    pending.current = true;
    setError("");
    try {
      const { data } = await login({ variables: { email: email.trim(), password } });
      if (!data?.loginCustomer?.customer?.id) throw new Error("Missing customer");
      await completeLogin();
    } catch (_) { setError(text("loginError")); }
    finally { pending.current = false; }
  };
  return <CommonLayout title={text("signIn")}><section className="hs-container hs-page-space hs-auth"><div className="hs-page-heading"><span className="hs-eyebrow">HIGHSTYLE / {text("account")}</span><h1>{text("welcome")}</h1><p>{text("welcomeBody")}</p></div>
    <div className="hs-card">{router.query.registered === "1" && <p className="hs-notice hs-notice-success" role="status">{text("registered")}</p>}{error && <p className="hs-notice hs-notice-error" role="alert">{error}</p>}
      {available && <button className="hs-button hs-button-outline hs-button-wide" type="button"
        onClick={passkeyLogin} disabled={!ready || busy} aria-busy={authenticating}>
        {authenticating ? text("loggingIn") : (locale === "ar" ? "الدخول بمفتاح المرور" : "Sign in with a passkey")}
      </button>}
      <form method="post" onSubmit={submit} aria-busy={!ready || busy} data-ready={ready} data-testid="login-form"><label className="hs-field"><span>{text("email")}</span><input type="email" name="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required maxLength={254} disabled={!ready || busy} /></label><label className="hs-field"><span>{text("password")}</span><input type="password" name="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required maxLength={128} disabled={!ready || busy} /></label><LocalLink href="/page/account/forget-pwd" className="hs-text-button">{text("forgot")}</LocalLink><button type="submit" className="hs-button hs-button-wide" disabled={!ready || busy}>{text(loading ? "loggingIn" : "signIn")}<Icon name="arrow" size={18} /></button></form></div>
    <p className="hs-auth-alternate">{text("newHere")} <LocalLink href={`/page/account/register?returnTo=${encodeURIComponent(returnTo)}`}>{text("createAccount")}</LocalLink></p>
  </section></CommonLayout>;
}

// Render a fresh document for the requested locale; static auto-optimization
// otherwise emits one English/LTR HTML shell for every dynamic [lng] route.
export async function getServerSideProps() {
  return { props: {} };
}
