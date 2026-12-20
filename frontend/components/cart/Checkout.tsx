import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { isRecord } from "../../../shared/record.ts";
import type { Address } from "../../GraphQL/Queries/orderQueries";
import Icon from "../storefront/Icon";
import useStoreText from "../storefront/useStoreText";
import { formatMoney } from "../storefront/commerce";
import type { CartState } from "./useCart";
import css from "./cart.module.css";

const emptyAddress: Address = { street: "", city: "", state: "", postalCode: "", country: "" };
const fields = [
  ["street", "street-address"], ["city", "address-level2"], ["state", "address-level1"],
  ["postalCode", "postal-code"], ["country", "country-name"],
] as const;
const storageKey = "highstyle:delivery";

function savedDelivery(customerId: string): Address {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    if (isRecord(saved) && saved.customerId === customerId && isRecord(saved.address)) {
      const address = { ...emptyAddress };
      for (const [field] of fields) {
        const value = saved.address[field];
        if (typeof value === "string") address[field] = value.slice(0, 200);
      }
      return address;
    }
  } catch { /* An unavailable or malformed session starts with empty fields. */ }
  return emptyAddress;
}

export function CheckoutForm({ state, children }: { state: CartState; children: ReactNode }) {
  const { text } = useStoreText();
  const { customerId, busy, checkout } = state;
  const [address, setAddress] = useState(() => savedDelivery(customerId));
  useEffect(() => {
    try { sessionStorage.setItem(storageKey, JSON.stringify({ customerId, address })); } catch { /* Storage is optional. */ }
  }, [address, customerId]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const shippingAddress = { ...address };
    for (const [key] of fields) shippingAddress[key] = address[key].trim();
    void checkout(shippingAddress);
  }
  return <form data-testid="cart-checkout" className={css.grid} onSubmit={submit} aria-busy={!!busy}>
    {children}
    <section className={css.address} aria-labelledby="delivery-heading">
      <h2 id="delivery-heading">{text("address")}</h2>
      <p>{text("addressBody")}</p>
      <div className="hs-form-grid">
        {fields.map(([key, autoComplete]) => <label key={key} className={key === "street" ? "hs-field hs-field-wide" : "hs-field"}>
          <span>{text(key)} <span aria-hidden="true">*</span></span>
          <input name={key} autoComplete={autoComplete} value={address[key]}
            onChange={event => {
              const value = event.target.value;
              setAddress(previous => ({ ...previous, [key]: value }));
            }}
            required maxLength={200} disabled={busy === "checkout"} />
        </label>)}
      </div>
    </section>
  </form>;
}

export function Payment({ state }: { state: CartState }) {
  const { text, locale } = useStoreText();
  const { busy, disabled, cart, checkoutEnabled } = state;
  return <section className={css.payment}>
    <div className={css.row}><h2>{text("summary")}</h2><strong><bdi>{formatMoney(cart?.totalAmount, locale)}</bdi></strong></div>
    <p>{text("latestPrice")}</p>
    {!checkoutEnabled && <p className={css.unavailable} role="status">{text("checkoutUnavailable")}</p>}
    {checkoutEnabled && process.env.NEXT_PUBLIC_PAYMENT_MODE === "test" && <p>{text("testCheckout")}</p>}
    <button data-testid="checkout-submit" type="submit" className="hs-button hs-button-wide" disabled={!checkoutEnabled || disabled}>
      <Icon name="lock" size={18} />
      {text(busy === "checkout" ? "checkoutBusy" : "checkout")}
      {busy === "checkout" && <span className="hs-spinner" />}
    </button>
    {checkoutEnabled && <p>{text("securePayment")}</p>}
  </section>;
}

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
