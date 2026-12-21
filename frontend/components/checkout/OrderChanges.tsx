import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation } from "@apollo/client/react";
import { emptyAddress, isValidAddress, normalizeAddress } from "../../../API/shared/checkoutAddress.ts";
import type { Order } from "../../GraphQL/Queries/orderQueries";
import Icon from "../storefront/Icon";
import useStoreText from "../storefront/useStoreText";
import AddOrderItem from "./AddOrderItem";
import AddressFields from "./AddressFields";
import { editableAddress, remainingSeconds, remainingTime } from "./orderWindow";
import { CANCEL_PAID, EDIT_ADDRESS } from "./postPurchaseOperations";
import { postPurchaseText } from "./postPurchaseText";
import css from "./postPurchase.module.css";

type Action = "address" | "add" | "cancel";
type Props = { order: Order; customerId: string; reload: () => Promise<unknown> };

function useRemaining(order: Order) {
  const [now, setNow] = useState(Date.now);
  const seconds = remainingSeconds(order, now);
  const active = seconds > 0;
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    function sync() {
      clearInterval(timer);
      if (document.visibilityState === "hidden") return;
      setNow(Date.now());
      timer = setInterval(() => setNow(Date.now()), 1000);
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [active]);
  return seconds;
}

export default function OrderChanges({ order, customerId, reload }: Props) {
  const { locale } = useStoreText();
  const copy = postPurchaseText(locale);
  const seconds = useRemaining(order);
  const [action, setAction] = useState<Action>();
  const [address, setAddress] = useState(() => order.shippingAddress ? editableAddress(order.shippingAddress) : emptyAddress);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"saved" | "error">();
  const pending = useRef(false);
  const [edit] = useMutation(EDIT_ADDRESS);
  const [cancel] = useMutation(CANCEL_PAID);
  const panel = useRef<HTMLElement>(null);

  if (!order.editUntil || order.isGulf || order.isCjSandbox || order.cancellationRequestedAt || order.orderStatus !== "PENDING") return null;
  if (!seconds && !busy) return <p role="status" className={css.closed}>{copy.closed}</p>;

  function toggle(next: Action) {
    setNotice(undefined);
    if (next === "address" && order.shippingAddress) setAddress(editableAddress(order.shippingAddress));
    setAction(previous => previous === next ? undefined : next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !remainingSeconds(order, Date.now()) || (action !== "address" && action !== "cancel")) return;
    if (action === "address" && !isValidAddress(address)) return;
    pending.current = true;
    setBusy(true);
    setNotice(undefined);
    try {
      const orderId = order.id;
      const result = action === "address"
        ? (await edit({ variables: { orderId, shippingAddress: normalizeAddress(address) } })).data?.editOrderAddress
        : (await cancel({ variables: { orderId } })).data?.cancelPaidOrder;
      if (result?.id !== orderId) throw new Error("Unconfirmed order edit");
      setAction(undefined);
      if (action === "address") setNotice("saved");
      panel.current?.focus();
    } catch { setNotice("error"); }
    finally {
      // Re-read authoritative status even if the mutation's response was lost.
      await reload().catch(() => setNotice("error"));
      pending.current = false;
      setBusy(false);
    }
  }

  const actions: Action[] = ["address", "cancel"];
  if (!order.parentOrder && process.env.NEXT_PUBLIC_CHECKOUT_ENABLED === "true") actions.splice(1, 0, "add");
  return <section ref={panel} tabIndex={-1} aria-labelledby="order-actions" className={css.panel}>
    <div className={css.heading}>
      <div><h2 id="order-actions">{copy.actions}</h2><p>{copy.until}</p></div>
      <span className={css.timer} role="timer" aria-label={copy.timeLeft} dir="ltr">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
        </svg>
        {remainingTime(seconds)}
      </span>
    </div>
    <div className={css.actions}>
      {actions.map(item => <button type="button" className={css.action} key={item}
        data-danger={item === "cancel"} onClick={() => toggle(item)} disabled={busy}
        aria-expanded={action === item} aria-controls={"order-" + item}>
        <Icon size={18} name={item === "address" ? "box" : item === "add" ? "plus" : "close"} />
        {copy[item]}
      </button>)}
    </div>
    {notice === "saved" && <p role="status">{copy.saved}</p>}
    {notice === "error" && <p role="alert" className={css.error}>{copy.error}</p>}
    {actions.map(item => <div key={item} id={"order-" + item} hidden={action !== item}>
      {action === item && (item === "add" ?
        <AddOrderItem order={order} customerId={customerId} busy={busy} setBusy={setBusy} /> :
        <form className={css.editor} method="post" onSubmit={submit} aria-busy={busy}>
          {item === "address" ?
            <AddressFields value={address} onChange={setAddress} locale={locale} disabled={busy} /> :
            <p>{copy.cancelNote}</p>}
          <button type="submit" className={css.button} data-danger={item === "cancel"} disabled={busy || !seconds}>
            {busy && <span className="hs-spinner" />}{item === "address" ? copy.save : copy.confirm}
          </button>
        </form>)}
    </div>)}
  </section>;
}
