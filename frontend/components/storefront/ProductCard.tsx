import { useEffect, useId, useRef, useState } from "react";
import LocalLink from "../LocalLink";
import type useAddToCart from "./useAddToCart";
import { type Product, type ProductKind, availableUnits, discountedAmount } from "./commerce";
import useStoreText from "./useStoreText";
import Icon from "./Icon";
import ProductCardMedia from "./ProductCardMedia";
import ProductPrice from "./ProductPrice";
import { showImageFallback } from "./ProductGallery";
import { cardPhotos, resolveChoice, visibleRating } from "./productCardState";
import styles from "./ProductCard.module.css";

type CardProps = Pick<ReturnType<typeof useAddToCart>, "add" | "busyId"> & {
  product: Product;
  kind: ProductKind;
  error?: string;
};

type Choices = {
  values: string[];
  selected: string | null;
  select: (value: string) => void;
  label: string;
  disabled: boolean;
  swatches?: boolean;
};

function Options({ values, selected, select, label, disabled, swatches }: Choices) {
  if (!values.length) return null;
  return <fieldset className="hs-options" disabled={disabled}>
    <legend>{label}</legend>
    <div>{values.map(value =>
      <button key={value} type="button" aria-pressed={selected === value} onClick={() => select(value)}>
        {swatches && <span aria-hidden="true" className="hs-color-dot" style={{ backgroundColor: value }} />}
        <bdi>{value}</bdi>
      </button>)}
    </div>
  </fieldset>;
}

export default function ProductCard({ product, kind, add, busyId, error }: CardProps) {
  const { text, locale } = useStoreText();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [selectedPhoto, selectPhoto] = useState("");
  const [selectedColor, selectColor] = useState("");
  const [selectedSize, selectSize] = useState("");
  const [choosing, setChoosing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [added, setAdded] = useState(false);
  const amount = discountedAmount(product);
  const available = availableUnits(product, kind) > 0 && amount !== null;
  const path = `/product-details/${product.id}`;
  const photos = cardPhotos(product.images);
  const index = Math.max(0, photos.indexOf(selectedPhoto));
  const rating = visibleRating(product.averageRating, product.reviewCount);
  const colors = product.colors ?? [];
  const sizes = product.sizes ?? [];
  const hasOptions = Boolean(colors.length || sizes.length);
  const color = resolveChoice(colors, selectedColor);
  const size = resolveChoice(sizes, selectedSize);
  const busy = busyId === product.id;
  const blocked = !!busyId || added;
  const incomplete = !available || color == null || size == null;

  useEffect(() => {
    if (busyId) setFailed(false);
  }, [busyId]);

  useEffect(() => {
    if (choosing) dialog.current?.showModal();
  }, [choosing]);

  useEffect(() => {
    if (!added) return;
    const timeout = window.setTimeout(() => setAdded(false), 2300);
    return () => window.clearTimeout(timeout);
  }, [added]);

  async function submit() {
    if (blocked || incomplete) return;
    setFailed(false);
    const success = await add(product, { kind, color, size });
    if (success) {
      dialog.current?.close();
      setAdded(true);
    } else {
      setFailed(true);
    }
  }

  const failure = failed && error ? <p role="alert">{error}</p> : null;
  const feedback = busy
    ? <><span className="hs-spinner" aria-hidden="true" />{text("adding")}</>
    : added && <><Icon name="check" size={17} />{text("added")}</>;

  const action = <button type="button" data-testid="add-to-cart" className={styles.action}
    onClick={submit} disabled={incomplete} aria-disabled={blocked || incomplete} data-added={added}>
    {feedback || <><Icon name="bag" size={17} />{text(available ? "add" : "soldOut")}</>}
  </button>;

  return <article className={styles.card} data-testid="product-card" data-product-id={product.id}>
    <ProductCardMedia title={product.title} path={path} photos={photos} index={index} select={selectPhoto}
      discount={amount == null ? null : product.discount} available={available} />
    <div className={styles.info}>
      <div className={styles.metadata}>
        <bdi>{product.category?.name || text(kind)}</bdi>
        {rating && <span className={styles.rating} role="img"
          aria-label={`${text("rating")} ${rating.average.toFixed(1)}/5 · ${text("reviews")} ${rating.count}`}>
          <Icon name="star" size={14} />
          <bdi>{rating.average.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</bdi>
          <span>({rating.count.toLocaleString(locale)})</span>
        </span>}
      </div>
      <h3><LocalLink href={path}><bdi>{product.title}</bdi></LocalLink></h3>
      <ProductPrice product={product} amount={amount} />
    </div>
    <div className={styles.controls}>
      {hasOptions && available ?
        <button type="button" data-testid="choose-options" className={styles.action} aria-haspopup="dialog"
          aria-disabled={blocked} data-added={added}
          onClick={() => {
            if (blocked) return;
            setFailed(false);
            setChoosing(true);
          }}>
          {feedback || <><Icon name="plus" size={17} />{text("choose")}</>}
        </button> : action}
      {!hasOptions && failure}
    </div>
    {choosing &&
      <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId} onClose={() => setChoosing(false)}>
        <div className={styles.summary}>
          <img src={photos[index]} alt="" loading="lazy" referrerPolicy="no-referrer"
            width="80" height="100" onError={showImageFallback} />
          <div>
            <h3 id={titleId}><bdi>{product.title}</bdi></h3>
            <ProductPrice product={product} amount={amount} />
          </div>
          <button className={styles.close} type="button" aria-label={text("close")} onClick={() => dialog.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <Options label={text("chooseColor")} values={colors} selected={color} select={selectColor} disabled={busy} swatches />
        <Options label={text("chooseSize")} values={sizes} selected={size} select={selectSize} disabled={busy} />
        {failure}
        {action}
      </dialog>}
  </article>;
}
