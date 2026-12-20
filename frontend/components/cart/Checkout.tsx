import Icon from "../storefront/Icon";
import useStoreText from "../storefront/useStoreText";
import type { CartState } from "./useCart";

export function CartFeedback({ state }: { state: CartState }) {
  const { text } = useStoreText();
  const { notice, failure, recovery, busy, cancel } = state;
  return <>
    <div className="hs-visually-hidden" role="status">{notice}</div>
    {failure && <p className="hs-notice hs-notice-error" role="alert"><Icon name="info" />{failure}</p>}
    {recovery.orderId && recovery.failed && <div className="hs-notice" role="alert">
      <Icon name="info" /><div>
        <p>{text("confirmationError")}</p>
        <button type="button" className="hs-text-button" onClick={() => recovery.refetch().catch(() => undefined)}>{text("checkStatus")}</button>
      </div>
    </div>}
    {recovery.checking && <p className="hs-notice" role="status">{text("confirming")}</p>}
    {recovery.orderId && recovery.active && !recovery.checking && !recovery.failed &&
      <div className="hs-notice hs-cancel-notice">
        <Icon name="info" /><div>
          <strong>{text("cancelled")}</strong><p>{text("cancelledBody")}</p>
          <button type="button" className="hs-text-button" disabled={!!busy} onClick={cancel}>
            {text(busy === "cancel" ? "cancelling" : "cancelCheckout")}
          </button>
        </div>
      </div>}
  </>;
}
