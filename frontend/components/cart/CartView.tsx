import { cartQuantity, type Cart } from "../../GraphQL/Queries/cartQueries";
import { DispatchNotice } from "../dispatch/Dispatch";
import LocalLink from "../LocalLink";
import Icon from "../storefront/Icon";
import useStoreText from "../storefront/useStoreText";
import { formatMoney } from "../storefront/commerce";
import { cartCopy } from "./copy";
import useCart, { type CartState } from "./useCart";
import { CartFeedback } from "./Checkout";
import CheckoutForm from "../checkout/CheckoutForm";
import useCustomer from "../storefront/useCustomer";
import { CartLine, SavedList } from "./CartLines";
import { Complement, Rewards } from "./Rewards";
import { Delivery, useEstimate } from "./Delivery";
import css from "./cart.module.css";

function ActiveCart({ cart, state, compact }: { cart: Cart; state: CartState; compact: boolean }) {
  const { customer } = useCustomer();
  const comparison = useEstimate(cart);
  const { estimate } = comparison;
  const { dispatch } = state;
  const regular = dispatch.kind === "regular";
  const contents = <div className={css.items}>
    {regular ? <Rewards estimate={estimate} /> : <DispatchNotice dispatch={dispatch} />}
    {cart.products.map(item => <CartLine key={item._id} item={item} change={state.change} disabled={state.disabled} />)}
    {regular && estimate.options.length > 0 && estimate.next && <Complement state={state} remainingMinor={estimate.remainingMinor} />}
  </div>;
  const delivery = regular && <Delivery {...comparison} />;
  if (compact || dispatch.kind === "blocked") return <>{contents}{delivery}<SavedList state={state} /></>;
  if (!customer || customer.id !== state.customerId) return null;
  return <>
    <CheckoutForm key={dispatch.kind} dispatch={dispatch} customer={customer} total={cart.totalAmount} count={cartQuantity(cart.products)}
      busy={state.busy === "checkout"} enabled={state.checkoutEnabled} disabled={state.disabled}
      onCheckout={state.checkout} error={state.checkoutError}>
      {contents}
      {delivery}
    </CheckoutForm>
    <SavedList state={state} />
  </>;
}

function Contents({ state, compact }: { state: CartState; compact: boolean }) {
  const { text } = useStoreText();
  const { cart, loading, error, refetch } = state;
  if (loading && !cart) return <div className={css.empty} role="status"><span className="hs-spinner" />{text("bag")}…</div>;
  if (error) return <div className={css.empty} role="alert">
    <p>{text("cartError")}</p>
    <button className="hs-button hs-button-outline" type="button" onClick={() => refetch().catch(() => undefined)}>{text("retry")}</button>
    <LocalLink href="/page/account/login" className="hs-text-button">{text("signIn")}</LocalLink>
  </div>;
  if (cart?.products.length) return <ActiveCart cart={cart} state={state} compact={compact} />;
  return <>
    <div className={css.empty}>
      <Icon name="bag" size={36} /><h2>{text("emptyBag")}</h2>
      {!cart?.savedProducts.length && <p>{text("emptyBagBody")}</p>}
      <LocalLink href="/#collection" className="hs-button hs-button-outline">{text("explore")}<Icon name="arrow" /></LocalLink>
    </div>
    <SavedList state={state} />
  </>;
}

export default function CartView({ customerId, close }: { customerId: string; close?: () => void }) {
  const state = useCart(customerId);
  const { text, locale } = useStoreText();
  const copy = cartCopy(locale);
  const count = cartQuantity(state.cart?.products ?? []);
  const heading = locale === "ar" ? "إتمام الطلب" : locale === "sv" ? "Till kassan" : "Checkout";
  const title = <>{text("bag")} <span className={css.count}>{count}</span></>;
  const contents = <>
    <CartFeedback state={state} />
    <Contents state={state} compact={!!close} />
  </>;
  if (close) return <div className={css.compact}>
    <div className={css.drawerHead}>
      <h2 id="mini-cart-title">{title}</h2>
      <button type="button" className="hs-icon-button" aria-label={copy.close} onClick={close}><Icon name="close" /></button>
    </div>
    <div className={css.scroll}>{contents}</div>
    <div className={css.drawerFoot}>
      <LocalLink data-testid="view-cart" href="/page/account/cart" className="hs-button hs-button-wide">
        {copy.view}
        {!!count && <bdi>{formatMoney(state.cart?.totalAmount, locale)}</bdi>}
        <Icon name="arrow" size={18} />
      </LocalLink>
    </div>
  </div>;
  return <section className={"hs-container " + css.page}>
    <div className={css.heading}>
      <h1 id="bag-title">{count ? heading : title}</h1>
      <LocalLink href="/#collection">{text("resume")} <Icon name="arrow" size={17} /></LocalLink>
    </div>
    {contents}
  </section>;
}
