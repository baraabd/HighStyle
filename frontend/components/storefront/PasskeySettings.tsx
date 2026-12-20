import { useEffect, useRef, useState, type FormEvent } from "react";
import { changeEnrollment, getEnrollment, usePasskeys } from "./usePasskeys";
import useCustomer from "./useCustomer";
import useStoreText from "./useStoreText";
import styles from "./PasskeySettings.module.css";

export default function PasskeySettings() {
  const { available, track } = usePasskeys();
  const { customer } = useCustomer();
  const { locale } = useStoreText();
  const [enrolled, setEnrolled] = useState<boolean>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const busy = useRef(false);
  const arabic = locale === "ar";
  const label = enrolled ? (arabic ? "إلغاء مفتاح المرور" : "Revoke passkey")
    : (arabic ? "إنشاء مفتاح مرور" : "Create a passkey");

  useEffect(() => {
    setEnrolled(undefined);
    setMessage("");
    if (!available || !customer?.id) return;
    const controller = new AbortController();
    getEnrollment(controller.signal).then(value => {
      if (!controller.signal.aborted) setEnrolled(value);
    }).catch(() => { /* Never imply that registration is possible when status is unknown. */ });
    return () => controller.abort();
  }, [available, customer?.id]);

  if (!available || enrolled === undefined) return null;
  const update = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const password = new FormData(form).get("currentPassword");
    if (typeof password !== "string" || !password) return;
    form.reset();
    busy.current = true;
    setPending(true);
    setMessage("");
    track("passkey_start");
    try {
      const result = await changeEnrollment(enrolled, password);
      if (result.enrolled !== !enrolled) throw new Error("Passkey state unchanged");
      setEnrolled(result.enrolled);
      track("passkey_success");
      setMessage(result.enrolled ? (arabic ? "تم إنشاء مفتاح المرور." : "Passkey created.")
        : (arabic ? "تم إلغاء المفتاح وإنهاء الجلسات الأخرى." : "Passkey revoked. Other sessions have ended."));
    } catch {
      track("passkey_error");
      setMessage(arabic ? "تحقق من كلمة المرور وأعد المحاولة على جهازك." : "Check your password and retry on your device.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  return <section className={styles.panel} aria-labelledby="passkey-title">
    <h2 id="passkey-title">{arabic ? "مفتاح المرور" : "Passkey"}</h2>
    <p>{enrolled
      ? (arabic ? "مفتاحك مفعّل. إلغاؤه ينهي الجلسات الأخرى." : "Your passkey is active. Revoking it signs out other sessions.")
      : (arabic ? "استخدم قفل جهازك للدخول لاحقًا. أكّد كلمة مرورك مرة واحدة." : "Use your device lock to sign in next time. Confirm your password once.")}</p>
    <form method="post" onSubmit={update} aria-busy={pending}>
      <label className="hs-field">{arabic ? "كلمة المرور الحالية" : "Current password"}
        <input name="currentPassword" type="password" autoComplete="current-password" maxLength={128} required disabled={pending} />
      </label>
      <button type="submit" className="hs-button" disabled={pending}>{label}</button>
    </form>
    <div role="status">{message}</div>
  </section>;
}
