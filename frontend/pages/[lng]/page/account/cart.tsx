import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@apollo/client/react";
import useRecovery from "../../../../components/storefront/useRecovery";
import CommonLayout from "../../../../components/shop/common-layout";
import { GET_CART, cartQuantity, type CartItem } from "../../../../GraphQL/Queries/cartQueries";
import type { Customer } from "../../../../GraphQL/Mutations/authMutations";
import CheckoutForm, { type CheckoutDetails } from "../../../../components/checkout/CheckoutForm";
import css from "../../../../components/checkout/checkout.module.css";
import { DELETE_CART_ITEM, UPDATE_CART_ITEM } from "../../../../GraphQL/Mutations/cartMutations";
import { CANCEL_CHECKOUT, CREATE_ORDER } from "../../../../GraphQL/Mutations/orderMutations";
import LocalLink from "../../../../components/LocalLink";
import Icon from "../../../../components/storefront/Icon";
import useStoreText from "../../../../components/storefront/useStoreText";
import useCustomer from "../../../../components/storefront/useCustomer";
import { checkoutDestination, formatMoney, imageSource } from "../../../../components/storefront/commerce";
import { validId } from "../../../../components/storefront/checkoutRecovery";

export default function CartPage() {
  const { customer, ready } = useCustomer();
  const { text } = useStoreText();
  return <CommonLayout title={text("bag")}>
    {!ready ? <div className="hs-empty" role="status">{text("bag")}…</div>
      : <CartContents key={customer?.id} customer={customer} />}
  </CommonLayout>;
}

function CartContents({ customer }: { customer: Customer | null }) {
  const customerId = customer?.id;
  const { text, locale } = useStoreText();
  const recovery = useRecovery(customerId);
  const checkoutOrder = recovery.orderId;
  const [checkoutError, setCheckoutError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const pending = useRef(false);
  const [updateCart] = useMutation(UPDATE_CART_ITEM);
  const [deleteCart] = useMutation(DELETE_CART_ITEM);
  const [createOrder] = useMutation(CREATE_ORDER);
  const [cancelCheckout] = useMutation(CANCEL_CHECKOUT);
  const { data, loading, error, refetch } = useQuery(GET_CART, {
    variables: { userId: customerId ?? "" },
    skip: !customerId,
    fetchPolicy: "network-only",
    notifyOnNetworkStatusChange: true,
  });
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      pending.current = false;
      setBusy(null);
      setActionError("");
      setCheckoutError("");
      if (!customerId) return;
      refetch().catch(() => {});
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [customerId, refetch]);
  const cart = data?.getCart;
  const items = cart?.products || [];
  const count = cartQuantity(items);
  const checkoutEnabled = process.env.NEXT_PUBLIC_CHECKOUT_ENABLED === "true";
  const mutateLine = async (item: CartItem, quantity: number) => {
    if (pending.current || recovery.blocked || !cart?.id) return;
    pending.current = true;
    setBusy(item._id);
    setActionError("");
    setCheckoutError("");
    setNotice("");
    try {
      if (quantity === 0) await deleteCart({ variables: { cartId: cart.id, productId: item._id } });
      else await updateCart({ variables: { cartId: cart.id, productId: item._id, newQuantity: quantity } });
      await refetch();
      setNotice(text(quantity === 0 ? "itemRemoved" : "cartUpdated"));
    } catch (_) { setActionError(text("updateError")); }
    finally { pending.current = false; setBusy(null); }
  };
  const beginCheckout = async (details: CheckoutDetails) => {
    if (!customerId || pending.current || recovery.blocked || !checkoutEnabled || !items.length || !cart?.id || error) return;

    pending.current = true;
    setBusy("checkout");
    setActionError("");
    setCheckoutError("");
    try {
      const { data } = await createOrder({ variables: { customerId, cartId: cart.id, ...details, locale } });
      const orderId = data?.startCartCheckout?.order;
      if (!validId(orderId)) throw new Error("Missing order reference");
      await recovery.persist(orderId);
      const destination = checkoutDestination(data?.startCartCheckout?.paymentIntentClientSecret);
      if (!destination) throw new Error("Invalid checkout destination");
      window.location.assign(destination);
    } catch (_) {
      setCheckoutError(text("checkoutError"));
      void refetch().catch(() => undefined);
      pending.current = false;
      setBusy(null);
    }
  };
  const cancelPrevious = async () => {
    if (!customerId || pending.current || !checkoutOrder || !recovery.active || recovery.checking || recovery.failed) return;
    pending.current = true;
    setBusy("cancel");
    setActionError("");
    setCheckoutError("");
    try {
      const result = await cancelCheckout({ variables: { orderId: checkoutOrder } });
      if (result.data?.cancelCheckout?.id !== checkoutOrder || result.data.cancelCheckout.paymentStatus !== "FAILED") {
        throw new Error("Cancellation not confirmed");
      }
      await recovery.clear();
      setNotice(text("checkoutCancelled"));
      await refetch();
    } catch (_) { setActionError(text("cancelError")); recovery.refetch().catch(() => {}); }
    finally { pending.current = false; setBusy(null); }
  };
  if (loading && !data && customerId) return <div className="hs-container hs-empty" role="status"><span className="hs-spinner" />{text("bag")}…</div>;
  if (!customer) return <section className="hs-container hs-empty hs-page-space">
    <Icon name="bag" size={48} /><h1>{text("emptyBag")}</h1>
    <p>{locale === "ar" ? "أضف قطعك المفضلة وتابع الشراء كضيف." : locale === "sv" ? "Lägg till varor och handla som gäst." : "Add a piece to check out as a guest."}</p>
    <LocalLink href="/#collection" className="hs-button">{text("explore")}<Icon name="arrow" /></LocalLink>
    <LocalLink href={`/page/account/login?returnTo=${encodeURIComponent(`/${locale}/page/account/cart`)}`} className="hs-text-button">{text("signInBag")}</LocalLink>
  </section>;
  return <section className={`hs-container hs-page-space ${css.page}`}>
    <header className={css.heading}>
      <div>
        <span>{locale === "ar" ? "حقيبة التسوّق" : locale === "sv" ? "VARUKORG" : "SHOPPING BAG"}</span>
        <h1>{locale === "ar" ? "إتمام الطلب" : locale === "sv" ? "Till kassan" : "Checkout"}</h1>
      </div>
      <LocalLink href="/#collection" className={css.back}>{text("resume")}<Icon name="arrow" size={18} /></LocalLink>
    </header>
    <div aria-live="polite">{notice && <p className="hs-notice hs-notice-success"><Icon name="check" />{notice}</p>}</div>
    {actionError && <p className="hs-notice hs-notice-error" role="alert"><Icon name="info" />{actionError}</p>}
    {checkoutOrder && recovery.failed && <div className="hs-notice" role="alert"><Icon name="info" /><div><p>{text("confirmationError")}</p><button type="button" className="hs-text-button" onClick={() => recovery.refetch()}>{text("checkStatus")}</button></div></div>}
    {recovery.checking && <p className="hs-notice" role="status">{text("confirming")}</p>}
    {checkoutOrder && recovery.active && !recovery.checking && !recovery.failed && <div className="hs-notice hs-cancel-notice"><Icon name="info" /><div><strong>{text("cancelled")}</strong><p>{text("cancelledBody")}</p><button type="button" className="hs-text-button" disabled={!!busy} onClick={cancelPrevious}>{text(busy === "cancel" ? "cancelling" : "cancelCheckout")}</button></div></div>}
    {error ? <div className="hs-empty" role="alert"><p>{text("cartError")}</p><button className="hs-button hs-button-outline" type="button" onClick={() => refetch()}>{text("retry")}</button><LocalLink href="/page/account/login" className="hs-text-button">{text("signIn")}</LocalLink></div> : !cart || items.length === 0 ? <div className="hs-empty"><Icon name="bag" size={50} /><h2>{text("emptyBag")}</h2><p>{text("emptyBagBody")}</p><LocalLink href="/#collection" className="hs-button">{text("explore")}<Icon name="arrow" /></LocalLink></div> : <CheckoutForm
      customer={customer} total={cart.totalAmount} count={count} busy={busy === "checkout"} enabled={checkoutEnabled}
      disabled={!!busy || loading || recovery.blocked} onCheckout={beginCheckout} error={checkoutError}>
      <section className={css.panel}>
        <h2><span>01</span>{text("orderReview")}<small>{count} {text("items")}</small></h2>
        {items.map(item => <article className={css.line} key={item._id}>
          <LocalLink href={`/product-details/${item.ProductID}`} className={css.image}>
            <img src={imageSource(item.image)} alt={item.title} width="100" height="125" />
          </LocalLink>
          <div className={css.item}>
            <h3><LocalLink href={`/product-details/${item.ProductID}`}>{item.title}</LocalLink></h3>
            <p>{[item.size, item.color, formatMoney(item.price, locale)].filter(Boolean).join(" · ")}</p>
            <div className={css.actions}>
              <div className={css.quantity}>
                {[-1, 1].map(delta => <button key={delta} type="button"
                  aria-label={`${text(delta === -1 ? "decrease" : "increase")}: ${item.title}`}
                  disabled={!!busy || loading || recovery.blocked || (delta === -1 ? item.quantity <= 1 : item.quantity >= 99)}
                  onClick={() => mutateLine(item, item.quantity + delta)}>
                  <Icon name={delta === -1 ? "minus" : "plus"} size={16} />
                </button>)}
                <output aria-label={`${text("quantity")}: ${item.title}`}>{item.quantity}</output>
              </div>
              <button type="button" className={css.remove} aria-label={`${text("remove")}: ${item.title}`}
                disabled={!!busy || loading || recovery.blocked} onClick={() => mutateLine(item, 0)}>
                <Icon name="remove" size={17} />{text("remove")}
              </button>
            </div>
          </div>
          <strong><bdi>{formatMoney(item.totalAmount, locale)}</bdi></strong>
        </article>)}
        <p>{text("latestPrice")}</p>
      </section>
    </CheckoutForm>}
  </section>;
}
