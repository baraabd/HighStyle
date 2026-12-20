import { useId, useState } from "react";
import Icon from "../storefront/Icon";
import { formatMoney } from "../storefront/commerce";
import useStoreText from "../storefront/useStoreText";
import { cartCopy } from "./copy";
import { estimateCart, type DeliveryMethod } from "./estimate";
import type { Cart } from "../../GraphQL/Queries/cartQueries";
import css from "./cart.module.css";

export function useEstimate(cart: Cart) {
  const key = "highstyle:cart-delivery:" + cart.userId;
  const [method, select] = useState<DeliveryMethod>(() => {
    try {
      const value = sessionStorage.getItem(key);
      if (value === "pickup" || value === "express") return value;
    } catch { /* Comparison also works with private storage disabled. */ }
    return "home";
  });
  const hasPhysical = cart.products.some(item => item.productType !== "DIGITAL");
  const estimate = estimateCart(cart.totalAmount, method, hasPhysical);
  function choose(value: DeliveryMethod) {
    select(value);
    try { sessionStorage.setItem(key, value); } catch { /* Keep this view's selection. */ }
  }
  return { method, choose, estimate };
}

export function Delivery({ method, choose, estimate }: ReturnType<typeof useEstimate>) {
  const { locale, text } = useStoreText();
  const copy = cartCopy(locale);
  const group = useId();
  const amount = (minor: number) => <bdi>{formatMoney(minor / 100, locale)}</bdi>;
  return <div className={css.delivery}>
    {!!estimate.options.length && <fieldset>
      <legend>{copy.delivery}</legend>
      {estimate.options.map(option => <label key={option.method} data-selected={method === option.method}>
        <input type="radio" name={group} value={option.method} checked={method === option.method}
          onChange={() => choose(option.method)} />
        <Icon name={option.method} size={20} />
        <span>{copy[option.method]}<small>{copy.days(option.minDays, option.maxDays)}</small></span>
        <strong>{option.feeMinor ? amount(option.feeMinor) : copy.free}</strong>
      </label>)}
    </fieldset>}
    <dl aria-live="polite" aria-atomic="true">
      <div><dt>{text("subtotal")}</dt><dd>{amount(estimate.subtotalMinor)}</dd></div>
      {estimate.options.length > 0 && <div><dt>{copy[method]}</dt><dd>{estimate.shippingMinor ? amount(estimate.shippingMinor) : copy.free}</dd></div>}
      {estimate.discountMinor > 0 && <div><dt>{copy.discountLine}</dt><dd>−{amount(estimate.discountMinor)}</dd></div>}
      <div className={css.total}><dt>{copy.estimate}</dt><dd data-testid="delivery-estimate">{amount(estimate.totalMinor)}</dd></div>
    </dl>
    <p>{copy.simulation}</p>
  </div>;
}
