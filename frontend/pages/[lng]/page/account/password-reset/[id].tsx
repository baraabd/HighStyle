import { useState, type FormEvent } from "react";
import { useMutation } from "@apollo/client/react";
import { useRouter } from "next/router";
import { toast } from "react-toastify/unstyled";
import CommonLayout from "../../../../../components/shop/common-layout";
import { RESET_PASSWORD } from "../../../../../GraphQL/Mutations/authMutations";
import useFormReady from "../../../../../components/storefront/useFormReady";
import useStoreText from "../../../../../components/storefront/useStoreText";

export default function PasswordReset() {
  const router = useRouter();
  const { locale, text } = useStoreText();
  const token = router.query.id;
  const ready = useFormReady(router.isReady);
  const [reset, { loading }] = useMutation(RESET_PASSWORD);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || loading) return;
    const values = new FormData(event.currentTarget);
    const newPassword = values.get("password");
    if (typeof newPassword !== "string" || newPassword !== values.get("confirmPassword")) {
      setError(text("passwordsMismatch"));
      return;
    }
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) {
      setError(text("resetFailure"));
      return;
    }
    setError("");
    try {
      await reset({ variables: { token, newPassword } });
      toast.success(text("resetSuccess"));
      await router.replace(`/${locale}/page/account/login`);
    } catch { setError(text("resetFailure")); }
  }

  return <CommonLayout title={text("resetPassword")}>
    <section className="hs-container hs-page-space hs-auth">
      <h1>{text("resetPasswordTitle")}</h1>
      <form className="hs-card" method="post" onSubmit={submit} aria-busy={!ready || loading}
        data-ready={ready} data-testid="password-reset-form">
        {["password", "confirmPassword"].map(name => (
          <label key={name} className="hs-field">{text(name === "password" ? "newPassword" : "confirmNewPassword")}
            <input id={name} type="password" name={name} autoComplete="new-password" minLength={10}
              maxLength={128} required disabled={!ready || loading} aria-describedby="hint" />
          </label>
        ))}
        <p id="hint">{text("passwordHint")}</p>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="hs-button" disabled={!ready || loading}>{text("resetPassword")}</button>
      </form>
    </section>
  </CommonLayout>;
}
