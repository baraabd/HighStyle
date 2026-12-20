import { useState } from "react";
import { type Product, availableUnits, discountedAmount, formatMoney } from "./commerce";
import { useExperience } from "./Experience";
import { type productFacts, unitEstimate } from "./productDetails";
import ProductComparison from "./ProductComparison";
import css from "./productDetails.module.css";
import useAddToCart from "./useAddToCart";
import useStoreText from "./useStoreText";
import Icon from "./Icon";
import ProductPrice from "./ProductPrice";

type VariantProps = {
  legend: string;
  values: string[] | null | undefined;
  value: string;
  disabled: boolean;
  onChange: (choice: string) => void;
  swatches?: boolean;
};

function ProductOptions({ legend, values, value, disabled, onChange, swatches }: VariantProps) {
  const options = [...new Set(values?.filter(Boolean))];
  if (!options.length) return null;
  return <fieldset className="hs-options">
    <legend>{legend} {value && <bdi>{value}</bdi>}</legend>
    <div>{options.map(choice =>
      <button key={choice} type="button" onClick={() => onChange(choice)}
        aria-pressed={value === choice} disabled={disabled}>
        {swatches && <span className="hs-color-dot" style={{ backgroundColor: choice }} />}
        <bdi>{choice}</bdi>
      </button>)}</div>
  </fieldset>;
}

type PurchaseProps = { item: Product; facts: ReturnType<typeof productFacts> };

export default function ProductPurchase({ item: product, facts }: PurchaseProps) {
  const { text, locale } = useStoreText();
  const ar = locale === "ar";
  const { enabled, track } = useExperience();
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [quantity, setQuantity] = useState(1);
  const { add, busyId, error } = useAddToCart();
  const digital = product.__typename === "DigitalProduct";
  const kind = digital ? "digital" : "physical";
  const stock = availableUnits(product, kind);
  const price = discountedAmount(product);
  const available = stock > 0 && price !== null;
  async function submit(checkout: boolean) {
    if (await add(product, { quantity, color, size, checkout, kind })) track("product_add", quantity);
  }
  const unknown = ar ? "لم يحدده البائع" : "Not provided by seller";
  const details = digital ? [
    [ar ? "الصيغة" : "Format", product.fileFormat], [ar ? "الإصدار" : "Version", product.version],
    [ar ? "الحجم" : "File size", product.fileSize], [ar ? "التوافق" : "Compatibility", product.compatibility?.join(", ")],
  ] : enabled ? [
    [ar ? "الخامات" : "Materials", facts.material || unknown],
    [ar ? "بلد المنشأ" : "Origin", facts.origin || unknown],
  ] : [];
  return <div className="hs-detail">
    <span className="hs-eyebrow">{product.category?.name || (digital ? text("digital") : "HIGHSTYLE")}</span>
    <h1>{product.title}</h1>
    <ProductPrice product={product} amount={price} />
    <p className={`hs-stock ${available ? "" : "hs-stock-unavailable"}`}><span />{text(available ? "inStock" : "soldOut")}</p>
    <ProductOptions legend={text("chooseColor")} values={product.colors} value={color}
      disabled={!!busyId} onChange={setColor} swatches />
    <ProductOptions legend={text("chooseSize")} values={product.sizes} value={size}
      disabled={!!busyId} onChange={setSize} />
    <div className="hs-detail-quantity">
      <span>{text("quantity")}</span>
      <div className="hs-quantity">
        <button type="button" onClick={() => setQuantity(previous => previous - 1)}
          disabled={quantity <= 1 || !!busyId || !available} aria-label={text("decrease")}>
          <Icon name="minus" size={18} />
        </button>
        <output aria-label={text("quantity")}>{quantity}</output>
        <button type="button" onClick={() => setQuantity(previous => previous + 1)}
          disabled={quantity >= stock || !!busyId || !available} aria-label={text("increase")}>
          <Icon name="plus" size={18} />
        </button>
      </div>
    </div>
    {enabled && <div className={css.estimate}>
      <div aria-live="polite">
        <span>{ar ? "الإجمالي المتوقع لهذه الكمية" : "Estimated total for this quantity"}</span>
        <strong><bdi>{formatMoney(unitEstimate(product, quantity), locale)}</bdi></strong>
      </div>
      <p>{ar ? "بعد خصم المنتج. تأكّد من الشحن والرسوم وأي قسيمة في السلة قبل الدفع." :
        "Includes the product discount. Check delivery, fees and any coupon in your bag before paying."}</p>
    </div>}
    {error && <p className="hs-notice hs-notice-error" role="alert">{error}</p>}
    <div className="hs-detail-actions">
      <button data-testid="add-to-cart" type="button" className="hs-button hs-button-outline"
        disabled={!available || !!busyId} onClick={() => void submit(false)}>
        {text(busyId ? "adding" : "add")}<Icon name="bag" size={19} />
      </button>
      <button data-testid="buy-now" type="button" className="hs-button"
        disabled={!available || !!busyId} onClick={() => void submit(true)}>
        {text("buyNow")}<Icon name="arrow" size={19} />
      </button>
    </div>
    <p className="hs-detail-note"><Icon name="info" size={16} />{text("stockNote")}</p>
    <section className="hs-detail-description">
      <h2>{text("description")}</h2>
      <p dir="auto">{product.description}</p>
      <dl>
        {details.map(([label, value]) => value && <div key={label}>
          <dt>{label}</dt><dd dir="auto">{value}</dd>
        </div>)}
        {product.SKU && <div><dt>{text("sku")}</dt><dd><bdi>{product.SKU}</bdi></dd></div>}
        {enabled && <div>
          <dt>{ar ? "سياسة الإرجاع" : "Return policy"}</dt>
          <dd dir="auto">{facts.returns ?? (ar ? "لم ينشر البائع سياسة لهذا المنتج. تحقّق من الشروط قبل الشراء." :
            "The seller has not published a policy for this item. Check the terms before buying.")}</dd>
        </div>}
      </dl>
    </section>
    {enabled && product.category?.id && <ProductComparison item={product} color={color} size={size} />}
  </div>;
}
