import LocalLink from "../LocalLink";
import type useAddToCart from "./useAddToCart";
import { type Product, type ProductKind, availableUnits, discountedAmount, imageSource } from "./commerce";
import useStoreText from "./useStoreText";
import Icon from "./Icon";
import ProductPrice from "./ProductPrice";
import { showImageFallback } from "./ProductGallery";

type CardProps = Pick<ReturnType<typeof useAddToCart>, "add" | "busyId"> & {
  product: Product;
  kind: ProductKind;
};

export default function ProductCard({ product, kind, add, busyId }: CardProps) {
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
    <div className="hs-product-info">
      <p className="hs-product-kind">{kind === "digital" ? text("digital") : product.category?.name || text("physical")}</p>
      <h3><LocalLink href={path}>{product.title}</LocalLink></h3>
      <ProductPrice product={product} amount={amount} />
      {options && <p className="hs-option-note">{[product.colors?.length ? `${product.colors.length} ${text("chooseColor").toLowerCase()}` : null, product.sizes?.join(" · ")].filter(Boolean).join(" / ")}</p>}
      {options && available ? <LocalLink href={path} className="hs-button hs-button-outline hs-card-button">{text("choose")}<Icon name="arrow" size={18} /></LocalLink> : <button data-testid="add-to-cart" type="button" className="hs-button hs-button-outline hs-card-button" disabled={!available || !!busyId} onClick={() => add(product, { kind })}><span>{busyId === product.id ? text("adding") : available ? text("add") : text("soldOut")}</span><Icon name="plus" size={18} /></button>}
    </div>
  </article>;
}
