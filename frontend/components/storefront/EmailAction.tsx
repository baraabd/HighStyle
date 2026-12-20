import { type FormEvent, type ReactNode } from "react";
import useFormReady from "./useFormReady";
import useStoreText from "./useStoreText";
import CommonLayout from "../shop/common-layout";

type EmailActionProps = {
  title: string;
  action: string;
  busy: boolean;
  failure: string;
  success?: string | null;
  send: (email: string) => Promise<unknown>;
  children?: ReactNode;
};

export default function EmailAction({ title, action, busy, failure, success, send, children }: EmailActionProps) {
  const { text } = useStoreText();
  const ready = useFormReady(true);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get("email");
    if (busy || !ready || typeof email !== "string" || !email.trim()) return;
    try { await send(email.trim()); }
    catch { /* The mutation exposes the error to the caller for localization. */ }
  }

  return <CommonLayout title={title}>
    <section className="hs-container hs-page-space hs-auth">
      <div className="hs-page-heading"><h1>{title}</h1></div>
      {success ? <p role="status">{success}</p> :
        <form className="hs-card" method="post" onSubmit={submit} aria-busy={busy}>
          <label className="hs-field">{text("email")}
            <input name="email" type="email" autoComplete="email" maxLength={254} required disabled={!ready || busy} />
          </label>
          {failure && <p role="alert">{failure}</p>}
          <button type="submit" className="hs-button" disabled={!ready || busy}>{action}</button>
        </form>}
      {children}
    </section>
  </CommonLayout>;
}
