import { sellerDeadline } from "../../../../../API/shared/catalogDiscovery.ts";
import { sellerMessage } from "../../../../components/storefront/checkoutContext";
import { isRecord } from "../../../../../shared/record.ts";
import React, { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@apollo/client/react";
import useRecovery from "../../../../components/storefront/useRecovery";
import CommonLayout from "../../../../components/shop/common-layout";
import { GET_CART, cartQuantity, type CartItem } from "../../../../GraphQL/Queries/cartQueries";
import type { Address } from "../../../../GraphQL/Queries/orderQueries";
import { DELETE_CART_ITEM, UPDATE_CART_ITEM } from "../../../../GraphQL/Mutations/cartMutations";
import { CANCEL_CHECKOUT, CREATE_ORDER } from "../../../../GraphQL/Mutations/orderMutations";
import LocalLink from "../../../../components/LocalLink";
import Icon from "../../../../components/storefront/Icon";
import useStoreText from "../../../../components/storefront/useStoreText";
import useCustomer from "../../../../components/storefront/useCustomer";
import { checkoutDestination, formatMoney } from "../../../../components/storefront/commerce";
import BagLines from "../../../../components/cart/BagLines";
import BagStatus from "../../../../components/cart/BagStatus";
import useBag from "../../../../components/cart/useBag";
import styles from "../../../../components/cart/bag.module.css";
import SavedAddress from "../../../../components/storefront/SavedAddress";
import { useExperience } from "../../../../components/storefront/Experience";
import { validId } from "../../../../components/storefront/checkoutRecovery";

const emptyAddress: Address = { street: "", city: "", state: "", postalCode: "", country: "" };
const fields = [["street", "street-address"], ["city", "address-level2"], ["state", "address-level1"], ["postalCode", "postal-code"], ["country", "country-name"]] as const;

function savedDelivery(customerId: string): Address {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem("highstyle:delivery") ?? "null");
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

export default function CartPage() {
  const { enabled } = useExperience();
  const { customer, ready } = useCustomer();
  const { text } = useStoreText();
  return <CommonLayout title={text("bag")}>
    {!ready ? <div className="hs-empty" role="status">{text("bag")}…</div>
      : <CartContents key={String(enabled) + customer?.id} customerId={customer?.id} />}
  </CommonLayout>;
}

function CartContents({ customerId }: { customerId?: string }) {
  const { text, locale } = useStoreText();
  const { enabled, track } = useExperience();
  const recovery = useRecovery(customerId);
  const bag = useBag(enabled ? customerId : undefined, recovery.blocked);
  const checkoutOrder = recovery.orderId;
  const [address, setAddress] = useState(() => customerId ? savedDelivery(customerId) : emptyAddress);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const pending = useRef(false);
  const [updateCart] = useMutation(UPDATE_CART_ITEM);
  const [deleteCart] = useMutation(DELETE_CART_ITEM);
  const [createOrder] = useMutation(CREATE_ORDER);
  const [cancelCheckout] = useMutation(CANCEL_CHECKOUT);
  const legacy = useQuery(GET_CART, {
    variables: { userId: customerId ?? "" },
    skip: enabled || !customerId,
    fetchPolicy: "network-only",
    notifyOnNetworkStatusChange: true,
  });
  const { loading, error } = enabled ? bag : legacy;
  const { refetch } = legacy;
  const { refresh } = bag;
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      pending.current = false;
      setBusy(null);
      setActionError("");
      if (!customerId) return;
      if (enabled) refresh();
      else refetch().catch(() => {});
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [customerId, enabled, refetch, refresh]);
  useEffect(() => {
    if (!customerId) return;
    try { sessionStorage.setItem("highstyle:delivery", JSON.stringify({ customerId, address })); } catch { /* Storage is optional. */ }
  }, [address, customerId]);
  const cart = enabled ? bag.cart : legacy.data?.getCart;
  const offer = enabled ? bag.cart?.offer : null;
  const net = ((Math.round((cart?.totalAmount ?? 0) * 100)) - (offer?.discountMinor ?? 0)) / 100;
  const needsSync = enabled && !bag.canPay;
  const days = enabled && bag.canPay ? sellerDeadline(bag.cart?.arrivals, address.country) : null;
  const retryCart = () => enabled ? refresh() : refetch().catch(() => undefined);
  const items = cart?.products || [];
  const count = cartQuantity(items);
  const checkoutEnabled = process.env.NEXT_PUBLIC_CHECKOUT_ENABLED === "true";
  const mutateLine = async (item: CartItem, quantity: number) => {
    if (pending.current || recovery.blocked || !cart?.id) return;
    if (enabled) {
      setActionError("");
      bag.change(item._id, quantity);
      return;
    }
    pending.current = true;
    setBusy(item._id);
    setActionError("");
    setNotice("");
    try {
      if (quantity === 0) await deleteCart({ variables: { cartId: cart.id, productId: item._id } });
      else await updateCart({ variables: { cartId: cart.id, productId: item._id, newQuantity: quantity } });
      await refetch();
      setNotice(text(quantity === 0 ? "itemRemoved" : "cartUpdated"));
    } catch (_) { setActionError(text("updateError")); }
    finally { pending.current = false; setBusy(null); }
  };
  const beginCheckout = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!customerId || pending.current || recovery.blocked || !checkoutEnabled || !items.length || !cart?.id || error || needsSync) return;
    if (fields.some(([key]) => !address[key].trim())) { setActionError(text("addressRequired")); return; }
    pending.current = true;
    track("checkout_start");
    setBusy("checkout");
    setActionError("");
    try {
      const shippingAddress = { ...address };
      for (const [key] of fields) shippingAddress[key] = address[key].trim();
      const confirmation = enabled ? await bag.checkout(shippingAddress, locale)
        : (await createOrder({ variables: { customerId, cartId: cart.id, shippingAddress, locale } })).data?.AddOrder;
      const orderId = confirmation?.order;
      if (!validId(orderId)) throw new Error("Missing order reference");
      await recovery.persist(orderId);
      const destination = checkoutDestination(confirmation?.paymentIntentClientSecret);
      if (!destination) throw new Error("Invalid checkout destination");
      window.location.assign(destination);
    } catch (_) {
      track("checkout_error");
      setActionError(enabled ? (locale === "ar" ? "تعذّر بدء الدفع. راجع الأسعار والمخزون، ثم تحقق من طلباتك قبل المحاولة مجددًا."
        : "Checkout could not start. Review prices and stock, then check your orders before trying again.") : text("checkoutError"));
      pending.current = false;
      setBusy(null);
    }
  };
  const cancelPrevious = async () => {
    if (!customerId || pending.current || !checkoutOrder || !recovery.active || recovery.checking || recovery.failed) return;
    pending.current = true;
    setBusy("cancel");
    setActionError("");
    try {
      const result = await cancelCheckout({ variables: { orderId: checkoutOrder } });
      if (result.data?.cancelCheckout?.id !== checkoutOrder || result.data.cancelCheckout.paymentStatus !== "FAILED") {
        throw new Error("Cancellation not confirmed");
      }
      await recovery.clear();
      setNotice(text("checkoutCancelled"));
      await retryCart();
    } catch (_) { setActionError(text("cancelError")); recovery.refetch().catch(() => {}); }
    finally { pending.current = false; setBusy(null); }
  };
  if (loading && !cart && customerId) return <div className="hs-container hs-empty" role="status"><span className="hs-spinner" />{text("bag")}…</div>;
  if (!customerId) return <section className="hs-container hs-empty hs-page-space"><Icon name="bag" size={48} /><h1>{text("signInBag")}</h1><p>{text("signInBagBody")}</p><LocalLink href={`/page/account/login?returnTo=${encodeURIComponent(`/${locale}/page/account/cart`)}`} className="hs-button">{text("signIn")}<Icon name="arrow" /></LocalLink></section>;
  return <section className={"hs-container hs-page-space hs-cart" + (enabled ? " " + styles.bag : "")}>
    <div className="hs-page-heading"><span className="hs-eyebrow">HIGHSTYLE / {text("bag")}</span><h1>{text("cartIntro")}</h1><p>{text("cartBody")}</p></div>
    <ol className="hs-steps" aria-label={text("checkout")}><li aria-current="step"><span>1</span>{text("orderReview")}</li><li><span>2</span>{text("delivery")}</li><li><span>3</span>{text("payment")}</li></ol>
    {enabled && <BagStatus bag={bag} />}
    <div aria-live="polite">{notice && <p className="hs-notice hs-notice-success"><Icon name="check" />{notice}</p>}</div>
    {actionError && <p className="hs-notice hs-notice-error" role="alert"><Icon name="info" />{actionError}</p>}
    {checkoutOrder && recovery.failed && <div className="hs-notice" role="alert"><Icon name="info" /><div><p>{text("confirmationError")}</p><button type="button" className="hs-text-button" onClick={() => recovery.refetch()}>{text("checkStatus")}</button></div></div>}
    {recovery.checking && <p className="hs-notice" role="status">{text("confirming")}</p>}
    {checkoutOrder && recovery.active && !recovery.checking && !recovery.failed && <div className="hs-notice hs-cancel-notice"><Icon name="info" /><div><strong>{text("cancelled")}</strong><p>{text("cancelledBody")}</p><button type="button" className="hs-text-button" disabled={!!busy} onClick={cancelPrevious}>{text(busy === "cancel" ? "cancelling" : "cancelCheckout")}</button></div></div>}
    {error ? <div className="hs-empty" role="alert"><p>{text("cartError")}</p><button className="hs-button hs-button-outline" type="button" onClick={retryCart}>{text("retry")}</button><LocalLink href="/page/account/login" className="hs-text-button">{text("signIn")}</LocalLink></div> : !cart || items.length === 0 ? <div className="hs-empty"><Icon name="bag" size={50} /><h2>{text("emptyBag")}</h2><p>{text("emptyBagBody")}</p><LocalLink href="/#collection" className="hs-button">{text("explore")}<Icon name="arrow" /></LocalLink></div> : <form data-testid="cart-checkout" className="hs-checkout-grid" onSubmit={beginCheckout} aria-busy={!!busy}>
      <div>
        <BagLines items={items} enhanced={enabled} onChange={mutateLine}
          locked={!!busy || loading || recovery.blocked || (enabled && bag.locked)} />
        <section className="hs-card hs-address" aria-labelledby="delivery-heading"><div className="hs-card-heading"><h2 id="delivery-heading">{text("address")}</h2><Icon name="box" /></div><p>{text("addressBody")}</p>
          {enabled && <SavedAddress customerId={customerId} address={address} setAddress={setAddress} locale={locale} disabled={!!busy} />}
          <div className="hs-form-grid">{fields.map(([key, autoComplete]) => <label key={key} className={key === "street" ? "hs-field hs-field-wide" : "hs-field"}><span>{text(key)} <span aria-hidden="true">*</span></span><input name={key} autoComplete={autoComplete} value={address[key]} onChange={event => setAddress(previous => ({ ...previous, [key]: event.target.value }))} required maxLength={200} disabled={busy === "checkout"} /></label>)}</div></section>
        <LocalLink href="/#collection" className="hs-continue"><Icon name="arrow" size={18} />{text("resume")}</LocalLink>
      </div>
      <aside className="hs-order-summary hs-card">
        <span className="hs-eyebrow">HIGHSTYLE</span>
        <h2>{text("summary")}</h2>
        <dl aria-live="polite">
          <div><dt>{text("subtotal")} ({count})</dt><dd>{formatMoney(cart.totalAmount, locale)}</dd></div>
          {offer && <div className={styles.offer}>
            <dt>{locale === "ar" ? "أفضل عرض متاح" : "Best available offer"} · <bdi>{offer.code}</bdi></dt>
            <dd><bdi>−{formatMoney(offer.discountMinor / 100, locale)}</bdi></dd>
          </div>}
          <div className="hs-summary-total"><dt>{text("total")}</dt><dd>{formatMoney(net, locale)}</dd></div>
        </dl>
        <p className="hs-small">{text("paymentTotal")}</p>
        {days && <p role="status">{sellerMessage(days, locale)}</p>}
        {enabled && <LocalLink href="/page/account/orders" className={styles.tracking}>
          {locale === "ar" ? "تتبّع طلباتي" : "Track my orders"}
        </LocalLink>}
        {!checkoutEnabled && <p className="hs-notice" role="status">{text("checkoutUnavailable")}</p>}
        {process.env.NEXT_PUBLIC_PAYMENT_MODE === "test" && <p className="hs-test-note">{text("testCheckout")}</p>}
        <button data-testid="checkout-submit" type="submit" className="hs-button hs-button-wide" disabled={!checkoutEnabled || !!busy || loading || recovery.blocked || needsSync}><span>{text(busy === "checkout" ? "checkoutBusy" : "checkout")}</span>{busy === "checkout" ? <span className="hs-spinner" /> : <Icon name="arrow" size={20} />}</button><p className="hs-secure-note"><Icon name="lock" size={16} /><span>{text("securePayment")}</span></p><p className="hs-small">{text("detailsSafe")}</p>
      </aside>
    </form>}
  </section>;
}
