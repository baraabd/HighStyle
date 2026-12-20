import { useEffect, useRef, useState } from "react";
import { CombinedGraphQLErrors } from "@apollo/client/errors";
import { useApolloClient, useMutation } from "@apollo/client/react";
import CommonLayout from "../../../../components/shop/common-layout";
import LocalLink from "../../../../components/LocalLink";
import { CUSTOMER_CHANGED } from "../../../../components/storefront/useCustomer";
import useStoreText from "../../../../components/storefront/useStoreText";
import { CLAIM_ORDER } from "../../../../components/checkout/postPurchaseOperations";
import { claimToken } from "../../../../components/checkout/orderWindow";
import { postPurchaseText } from "../../../../components/checkout/postPurchaseText";
import css from "../../../../components/checkout/postPurchase.module.css";

type Status = "loading" | "ready" | "busy" | "done" | "registered" | "invalid" | "claimError";

export default function ClaimOrder() {
  const { text, locale } = useStoreText();
  const copy = postPurchaseText(locale);
  const client = useApolloClient();
  const [claim] = useMutation(CLAIM_ORDER, { fetchPolicy: "no-cache" });
  const [status, setStatus] = useState<Status>("loading");
  const token = useRef<string | null>(null);
  const pending = useRef(false);

  useEffect(() => {
    // Email clients may prefetch URLs. Reading a link must never consume it.
    if (token.current) return;
    token.current = claimToken(window.location.hash);
    const path = window.location.pathname;
    window.history.replaceState({ ...window.history.state, as: path }, "", path);
    setStatus(token.current ? "ready" : "invalid");
  }, []);

  async function confirm() {
    if (!token.current || pending.current) return;
    pending.current = true;
    setStatus("busy");
    try {
      const result = await claim({ variables: { token: token.current } });
      if (!result.data?.claimGuestOrder?.id) throw new Error("Missing session");
      token.current = null;
      await client.clearStore();
      window.dispatchEvent(new Event(CUSTOMER_CHANGED));
      setStatus("done");
    } catch (error) {
      const code = CombinedGraphQLErrors.is(error) ? error.errors[0]?.extensions?.code : null;
      setStatus(code === "CONFLICT" ? "registered" : code === "BAD_USER_INPUT" ? "invalid" : "claimError");
    } finally { pending.current = false; }
  }

  const done = status === "done";
  const canConfirm = status === "ready" || status === "busy" || status === "claimError";
  const title = done ? copy.done : copy.claim;
  return <CommonLayout title={title}>
    <section className="hs-container hs-page-space hs-auth">
      <div className={css.panel} aria-busy={status === "busy"}>
        <h1>{title}</h1>
        {status === "loading" && <span className="hs-spinner" role="status" aria-label={text("account")} />}
        {done && <p role="status">{copy.password}</p>}
        {canConfirm && <p>{copy.claimNote}</p>}
        {(status === "registered" || status === "invalid" || status === "claimError") &&
          <p role="alert" className={css.error}>{copy[status]}</p>}
        {canConfirm && <button className={css.button} type="button" onClick={confirm}
          disabled={status === "busy"}>{copy.claim}</button>}
        {done || status === "invalid" ?
          <LocalLink href="/page/account/orders" className={css.button}>{text("orders")}</LocalLink> :
          <LocalLink href="/page/account/login" className="hs-text-button">{text("signIn")}</LocalLink>}
        {done && <LocalLink href="/page/account/forget-pwd" className="hs-text-button">{copy.setPassword}</LocalLink>}
      </div>
    </section>
  </CommonLayout>;
}

export async function getServerSideProps() {
  return { props: {} };
}
