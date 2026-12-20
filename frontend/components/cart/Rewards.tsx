import { useQuery } from "@apollo/client/react";
import { CART_COMPLEMENTS } from "../../GraphQL/Queries/cartQueries";
import LocalLink from "../LocalLink";
import Icon from "../storefront/Icon";
import { showImageFallback } from "../storefront/ProductGallery";
import { formatMoney, imageSource } from "../storefront/commerce";
import useStoreText from "../storefront/useStoreText";
import { cartCopy } from "./copy";
import { discountPercent, suggestComplement, type CartEstimate } from "./estimate";
import type { CartState } from "./useCart";
import css from "./cart.module.css";

const icons = { shipping: "box", gift: "gift", discount: "tag" } as const;

export function Rewards({ estimate }: { estimate: CartEstimate }) {
  const { locale } = useStoreText();
  const copy = cartCopy(locale);
  const names = { shipping: copy.shipping, gift: copy.gift, discount: copy.discount(discountPercent) };
  const { next, progress, remainingMinor, milestones } = estimate;
  const message = next ? copy.remaining(formatMoney(remainingMinor / 100, locale), names[next.id]) : copy.complete;
  return <section className={css.rewards}>
    <div className={css.kicker}>{copy.preview}</div>
    <h2 aria-live="polite" aria-atomic="true">{message}</h2>
    <div className={css.track} role="progressbar" aria-label={copy.preview}
      aria-valuenow={Math.round(progress * 100) / 100} aria-valuetext={message} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: progress + "%" }} />
    </div>
    <ol className={css.milestones}>
      {milestones.map(({ id, thresholdMinor, unlocked }) => <li key={id} data-reached={unlocked}>
        <Icon name={unlocked ? "check" : icons[id]} size={18} />
        <span>{names[id]}</span>
        <bdi>{formatMoney(thresholdMinor / 100, locale)}</bdi>
      </li>)}
    </ol>
  </section>;
}

export function Complement({ state, remainingMinor }: { state: CartState; remainingMinor: number }) {
  const { locale, text } = useStoreText();
  const copy = cartCopy(locale);
  const { data } = useQuery(CART_COMPLEMENTS, { fetchPolicy: "cache-and-network" });
  const result = suggestComplement(data?.physicalProducts?.products ?? [], state.cart?.products ?? [], remainingMinor);
  if (!result) return null;
  const { product, priceMinor, requiresOptions } = result;
  const href = "/product-details/" + product.id;
  return <section className={css.suggestion} data-testid="cart-suggestion" aria-label={copy.complement}>
    <img alt="" src={imageSource(product.images?.[0])} width="72" height="90" loading="lazy"
      onError={showImageFallback} referrerPolicy="no-referrer" />
    <div>
      <div className={css.kicker}>{copy.complement}</div>
      <h3><LocalLink href={href}><bdi>{product.title}</bdi></LocalLink></h3>
      <bdi>{formatMoney(priceMinor / 100, locale)}</bdi>
    </div>
    {requiresOptions ? <LocalLink href={href} className={css.outline}>{text("choose")}<Icon name="arrow" size={16} /></LocalLink>
      : <button type="button" className={css.outline} data-testid="add-suggestion" disabled={state.disabled}
        onClick={() => state.add(product, priceMinor)}>
        <Icon name="plus" size={16} />{text(state.busy === "add" ? "adding" : "add")}
      </button>}
  </section>;
}
