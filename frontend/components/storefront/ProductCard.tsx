import { useState } from "react";
import { estimatedDays } from "../../../API/shared/catalogDiscovery.ts";
import { useExperience } from "./Experience";
import { copyFor } from "../gulf/presentation";
import css from "../common/Collections/discovery.module.css";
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
  region?: string;
};

export default function ProductCard({ product, kind, add, busyId, region = "" }: CardProps) {
  const { text, locale } = useStoreText();
  const t = copyFor(locale);
  const { enabled, track } = useExperience();
  const [index, setIndex] = useState(0);
  const [color, setColor] = useState(product.colors?.length === 1 ? product.colors[0] : "");
  const [size, setSize] = useState(product.sizes?.length === 1 ? product.sizes[0] : "");
  const photos = product.images ?? [];
  const selectedPhoto = enabled && index < photos.length ? index : 0;
  const days = enabled && kind === "physical" ? estimatedDays(product.tags, region) : null;
  const colors = [...new Set(product.colors?.filter(Boolean))];
  const sizes = [...new Set(product.sizes?.filter(Boolean))];
  const ready = (!colors.length || colors.includes(color)) && (!sizes.length || sizes.includes(size));
  const amount = discountedAmount(product);
  const available = availableUnits(product, kind) > 0 && amount !== null;
  const options = Boolean(product.colors?.length || product.sizes?.length);
  const path = `/product-details/${product.id}`;
  return <article className={enabled ? "hs-product-card " + css.card : "hs-product-card"} data-testid="product-card" data-product-id={product.id}>
    <LocalLink href={path} className="hs-product-photo" aria-label={`${text("details")}: ${product.title}`}>
      <img src={imageSource(photos[selectedPhoto])} alt={product.title} width="520" height="650" loading="lazy" onError={showImageFallback} referrerPolicy="no-referrer" />
      {(product.discount ?? 0) > 0 && <span className="hs-product-badge">−{product.discount}%</span>}
      {!available && <span className="hs-unavailable-badge">{text("soldOut")}</span>}
      <span className="hs-photo-action"><Icon name="arrow" /></span>
    </LocalLink>
    <div className="hs-product-info">
      <p className="hs-product-kind">{kind === "digital" ? text("digital") : product.category?.name || text("physical")}</p>
      <h3><LocalLink href={path}>{product.title}</LocalLink></h3>
      <ProductPrice product={product} amount={amount} />
      {enabled && photos.length > 1 && <div className={css.images} role="group" aria-label={text("image")}>
        {photos.map((path, position) => <button key={path + position} type="button" aria-pressed={selectedPhoto === position}
          aria-label={text("image") + " " + (position + 1)}
          onClick={() => { setIndex(position); track("catalog_preview"); }}>{position + 1}</button>)}
      </div>}
      {enabled && <div className={css.preview}>
        {kind === "digital" ? <span>{product.compatibility?.join(" · ") || t("Digital item", "منتج رقمي")}</span>
          : available && region && <span><Icon name="box" size={16} />{days
            ? t("Seller estimate · within ", "تقدير البائع · خلال ") + new Intl.NumberFormat(locale, { style: "unit", unit: "day", unitDisplay: "long" }).format(days)
            : t("No estimate for this destination", "لا يتوفر تقدير لهذه الوجهة")}</span>}
        {options && available && <div className={css.choices}>
          {colors.length > 0 && <label>{text("chooseColor")}
            <select value={color} disabled={!!busyId} onChange={event => {
              setColor(event.currentTarget.value);
              track("catalog_preview");
            }}>
              <option value="">—</option>
              {colors.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>}
          {sizes.length > 0 && <label>{text("chooseSize")}
            <select value={size} disabled={!!busyId} onChange={event => {
              setSize(event.currentTarget.value);
              track("catalog_preview");
            }}>
              <option value="">—</option>
              {sizes.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>}
        </div>}
      </div>}
      {options && !enabled && <p className="hs-option-note">{[product.colors?.length ? `${product.colors.length} ${text("chooseColor").toLowerCase()}` : null, product.sizes?.join(" · ")].filter(Boolean).join(" / ")}</p>}
      {options && available && !enabled ? <LocalLink href={path} className="hs-button hs-button-outline hs-card-button">{text("choose")}<Icon name="arrow" size={18} /></LocalLink> : <button data-testid="add-to-cart" type="button" className="hs-button hs-button-outline hs-card-button" disabled={!available || !!busyId || (enabled && !ready)} onClick={() => add(product, { kind, color, size })}><span>{busyId === product.id ? text("adding") : !available ? text("soldOut") : ready ? text("add") : text("choose")}</span><Icon name="plus" size={18} /></button>}
    </div>
  </article>;
}
