import { DispatchOrigin } from "../dispatch/Dispatch";
import LocalLink from "../LocalLink";
import type useAddToCart from "./useAddToCart";
import { type Product, type ProductKind, availableUnits, discountedAmount, imageSource } from "./commerce";
import useStoreText from "./useStoreText";
import Icon from "./Icon";
import ProductPrice from "./ProductPrice";
import { showImageFallback } from "./ProductGallery";
import { daysLabel } from "./discovery/filterLabels";
import styles from "./discovery/discovery.module.css";

type CardProps = Pick<ReturnType<typeof useAddToCart>, "add" | "busyId"> & {
  product: Product;
  kind: ProductKind;
  reasons?: string[];
  compare?: { selected: boolean; full: boolean; toggle: (product: Product) => void };
};

function CatalogFacts({ product, reasons }: { product: Product; reasons: string[] }) {
  const { locale } = useStoreText();
  const ar = locale === "ar";
  const { repurchaseRate, deliveryDays, rainproof } = product;
  return <>
    {reasons.length > 0 && <ul data-testid="relaxation" className={styles.reasons}>
      {reasons.map(message => <li key={message}>{message}</li>)}
    </ul>}
    {(deliveryDays != null || rainproof) && <div className={styles.facts}>
      {deliveryDays != null && <span><Icon name="box" size={16} />
        {ar ? "توصيل متوقع" : "Est. delivery"} · {daysLabel(deliveryDays, locale)}</span>}
      {rainproof && <span><Icon name="check" size={16} />{ar ? "مقاوم للمطر" : "Rainproof"}</span>}
    </div>}
    {repurchaseRate != null && <details className={styles.trust}>
      <summary><Icon name="refresh" size={16} />
        <bdi>{new Intl.NumberFormat(locale, { style: "percent" }).format(repurchaseRate / 100)}</bdi>
        {ar ? "أعادوا الشراء" : "bought again"}<Icon name="info" size={15} />
      </summary>
      <p>{ar ? "نسبة من اشتروا هذا المنتج في طلبين مكتملين أو أكثر خلال 365 يومًا، من بين 20 مشتريًا مختلفًا على الأقل." :
        "Share of at least 20 buyers who bought this item in two or more completed orders in the past 365 days."}</p>
    </details>}
  </>;
}

export default function ProductCard({ product, kind, add, busyId, compare, reasons = [] }: CardProps) {
  const { text } = useStoreText();
  const amount = discountedAmount(product);
  const available = availableUnits(product, kind) > 0 && amount !== null;
  const options = Boolean(product.colors?.length || product.sizes?.length);
  const path = `/product-details/${product.id}`;
  return <article className="hs-product-card" data-testid="product-card" data-product-id={product.id}>
    <LocalLink href={path} className="hs-product-photo" aria-label={`${text("details")}: ${product.title}`}>
      <img src={imageSource(product.images?.[0])} alt={product.title} width="520" height="650" loading="lazy" onError={showImageFallback} referrerPolicy="no-referrer" />
      {(product.discount ?? 0) > 0 && <span className="hs-product-badge">−{product.discount}%</span>}
      {!available && <span className="hs-unavailable-badge">{text("soldOut")}</span>}
      <span className="hs-photo-action"><Icon name="arrow" /></span>
    </LocalLink>
    {compare && <button type="button" className={styles.compare} data-testid="compare-product"
      aria-label={text("compareTitle") + " " + product.title} aria-pressed={compare.selected}
      disabled={!compare.selected && compare.full} onClick={() => compare.toggle(product)}>
      <Icon name={compare.selected ? "check" : "plus"} size={16} />{text("compareTitle")}
    </button>}
    <div className="hs-product-info">
      <p className="hs-product-kind">{kind === "digital" ? text("digital") : product.category?.name || text("physical")}</p>
      <h3><LocalLink href={path}><bdi>{product.title}</bdi></LocalLink></h3>
      <ProductPrice product={product} amount={amount} />
      {product.cjCountryCode && <DispatchOrigin code={product.cjCountryCode} />}
      <CatalogFacts product={product} reasons={reasons} />
      {options && <p className="hs-option-note"><bdi>{[product.colors?.join(" · "), product.sizes?.join(" · ")].filter(Boolean).join(" / ")}</bdi></p>}
      {options && available ? <LocalLink href={path} className="hs-button hs-button-outline hs-card-button">{text("choose")}<Icon name="arrow" size={18} /></LocalLink> :
        <button data-testid="add-to-cart" type="button" className="hs-button hs-button-outline hs-card-button" disabled={!available || !!busyId}
          onClick={() => add(product, { kind })}><span>{busyId === product.id ? text("adding") : available ? text("add") : text("soldOut")}</span><Icon name="plus" size={18} /></button>}
    </div>
  </article>;
}
