import type { CartItem, SavedProduct } from "../../GraphQL/Queries/cartQueries";
import { DispatchOrigin } from "../dispatch/Dispatch";
import LocalLink from "../LocalLink";
import Icon from "../storefront/Icon";
import { formatMoney, imageSource } from "../storefront/commerce";
import { showImageFallback } from "../storefront/ProductGallery";
import useStoreText from "../storefront/useStoreText";
import { cartCopy } from "./copy";
import type { CartState } from "./useCart";
import css from "./cart.module.css";

type Controls = Pick<CartState, "change" | "disabled">;
type LineProps = Controls & { item: CartItem };

function Quantity({ item, change, disabled }: LineProps) {
  const { text } = useStoreText();
  return <div className={css.quantity}>
    <button type="button" aria-label={text("decrease") + ": " + item.title}
      disabled={disabled || item.quantity <= 1} onClick={() => change(item, item.quantity - 1)}>
      <Icon name="minus" size={16} />
    </button>
    <output aria-label={text("quantity") + ": " + item.title}>{item.quantity}</output>
    <button type="button" aria-label={text("increase") + ": " + item.title}
      disabled={disabled || item.quantity >= 99} onClick={() => change(item, item.quantity + 1)}>
      <Icon name="plus" size={16} />
    </button>
  </div>;
}

function SavedPrice({ item }: { item: SavedProduct }) {
  const { text, locale } = useStoreText();
  const copy = cartCopy(locale);
  const { price, currentPrice } = item;
  const difference = currentPrice === null ? 0 : Math.round(price * 100) - Math.round(currentPrice * 100);
  return <div className={css.priceWatch}>
    {currentPrice !== null && <strong><bdi>{formatMoney(currentPrice, locale)}</bdi> {copy.each}</strong>}
    {difference !== 0 && <del aria-label={copy.savedPrice}><bdi>{formatMoney(price, locale)}</bdi></del>}
    {difference > 0 && <span className={css.drop} data-testid="price-drop">
      {copy.drop} <bdi>−{formatMoney(difference / 100, locale)}</bdi>
    </span>}
    {!item.available && <span>{text("soldOut")}</span>}
  </div>;
}

export function CartLine({ item, change, disabled }: Controls & { item: CartItem | SavedProduct }) {
  const { text, locale } = useStoreText();
  const copy = cartCopy(locale);
  const href = "/product-details/" + item.ProductID;
  const saved = "currentPrice" in item;
  const remove = saved ? copy.removeSaved : text("remove");
  return <article className={css.line + (saved ? "" : " hs-cart-item")}>
    <LocalLink href={href} className={css.photo} aria-label={text("details") + ": " + item.title}>
      <img src={imageSource(item.image)} alt="" width="128" height="160" loading="lazy"
        referrerPolicy="no-referrer" onError={showImageFallback} />
    </LocalLink>
    <div className={css.details}>
      <div className={css.row}>
        <h3><LocalLink href={href}><bdi>{item.title}</bdi></LocalLink></h3>
        {!saved && <strong><bdi>{formatMoney(item.totalAmount, locale)}</bdi></strong>}
      </div>
      <p className={css.options}><bdi>{[item.color, item.size].filter(Boolean).join(" · ")}</bdi>
        {saved && <span>{text("quantity")} × {item.quantity}</span>}
        {!saved && item.quantity > 1 && <span><bdi>{formatMoney(item.price, locale)}</bdi> {copy.each}</span>}
      </p>
      {item.cjCountryCode && <DispatchOrigin code={item.cjCountryCode} />}
      {saved && <SavedPrice item={item} />}
    </div>
    <div className={css.actions}>
      {!saved && <Quantity item={item} change={change} disabled={disabled} />}
      {saved ? <button className={css.action} type="button" data-testid="restore-saved"
        disabled={disabled || !item.available} onClick={() => change(item, "restore")}>
        <Icon name="bag" size={17} />{copy.restore}
      </button> : <button className={css.action} type="button" data-testid="save-for-later"
        disabled={disabled} onClick={() => change(item, "save")}>
        <Icon name="bookmark" size={17} />{copy.save}
      </button>}
      <button className={css.remove} type="button" title={remove} aria-label={remove + ": " + item.title}
        disabled={disabled} onClick={() => change(item, saved ? "dismiss" : "remove")}>
        <Icon name="remove" size={18} />
      </button>
    </div>
  </article>;
}

export function SavedList({ state }: { state: CartState }) {
  const { text, locale } = useStoreText();
  const copy = cartCopy(locale);
  const saved = state.cart?.savedProducts;
  if (!saved?.length) return null;
  return <section className={css.saved} aria-label={copy.saved}>
    <div className={css.row}>
      <h2>{copy.saved} <span className={css.count}>{saved.length}</span></h2>
      <button type="button" className={css.action} onClick={() => state.refetch().catch(() => undefined)}
        disabled={state.disabled} aria-label={text("refresh")} title={text("refresh")}>
        <Icon name="refresh" size={18} />
      </button>
    </div>
    <p>{copy.watching}</p>
    {saved.map(item => <CartLine key={item._id} item={item} disabled={state.disabled} change={state.change} />)}
  </section>;
}
