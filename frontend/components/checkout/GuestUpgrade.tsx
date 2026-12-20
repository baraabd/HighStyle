import { useEffect, useRef, useState } from "react";
import { CombinedGraphQLErrors } from "@apollo/client/errors";
import { useMutation } from "@apollo/client/react";
import Icon from "../storefront/Icon";
import { REQUEST_UPGRADE } from "./postPurchaseOperations";
import { postPurchaseText } from "./postPurchaseText";
import css from "./postPurchase.module.css";

export default function GuestUpgrade({ orderId, locale }: { orderId: string; locale: string }) {
  const copy = postPurchaseText(locale);
  const [send] = useMutation(REQUEST_UPGRADE);
  const [status, setStatus] = useState<"idle" | "busy" | "sent" | "wait" | "error">("idle");
  const [retry, setRetry] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    if (status !== "sent" && status !== "wait") return;
    const timeout = setTimeout(() => setRetry(true), 60_000);
    return () => clearTimeout(timeout);
  }, [status]);

  async function requestLink() {
    if (pending.current) return;
    pending.current = true;
    setRetry(false);
    setStatus("busy");
    try {
      const result = await send({ variables: { orderId, locale } });
      setStatus(result.data?.requestGuestUpgrade ? "sent" : "error");
    } catch (error) {
      const rateLimited = CombinedGraphQLErrors.is(error) &&
        error.errors.some(item => item.extensions?.code === "RATE_LIMITED");
      setStatus(rateLimited ? "wait" : "error");
    } finally { pending.current = false; }
  }

  return <section className={css.invitation} aria-labelledby="guest-title">
    <div>
      <h2 id="guest-title">{copy.upgrade}</h2>
      <p role="status">{status === "sent" ? copy.sent : status === "wait" ? copy.wait : copy.invite}</p>
      {status === "error" && <p className={css.error} role="alert">{copy.mailError}</p>}
    </div>
    {(retry || (status !== "sent" && status !== "wait")) &&
      <button type="button" className={css.button} disabled={status === "busy"} onClick={requestLink}>
        <Icon name="user" size={18} />{retry ? copy.resend : copy.send}
      </button>}
  </section>;
}
