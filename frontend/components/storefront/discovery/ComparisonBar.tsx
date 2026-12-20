import { useId, useRef, useState } from "react";
import LocalLink from "../../LocalLink";
import { imageSource, type Product, type ProductKind } from "../commerce";
import Icon from "../Icon";
import { showImageFallback } from "../ProductGallery";
import useStoreText from "../useStoreText";
import { COMPARISON_LIMIT, differences } from "./comparison";
import styles from "./comparison.module.css";

type Props = {
  products: Product[];
  kind: ProductKind;
  onRemove: (id: string) => void;
  onClear: () => void;
};

function Thumbnail({ product }: { product: Product }) {
  return <img src={imageSource(product.images?.[0])} alt="" width="34" height="42"
    referrerPolicy="no-referrer" onError={showImageFallback} />;
}

export default function ComparisonBar({ products, kind, onRemove, onClear }: Props) {
  const { text, locale } = useStoreText();
  const ar = locale === "ar";
  const panelId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const clear = useRef<HTMLButtonElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  const count = products.length;
  if (!count) return null;
  const ready = count >= 2;
  const open = ready && !collapsed;
  const rows = open ? differences(products, kind, locale) : [];
  const title = ready ? (ar ? "الفروقات فقط" : "Differences only") : (ar ? "اختر منتجًا آخر للمقارنة" : "Pick another item to compare");

  return <aside aria-label={text("compareTitle")} className={styles.bar} data-expanded={open}
    onKeyDown={event => {
      if (open && event.key === "Escape") {
        setCollapsed(true);
        toggle.current?.focus();
      }
    }}>
    <div className={styles.toolbar}>
      {!open && <span className={styles.preview} aria-hidden="true">
        {products.map(product => <Thumbnail key={product.id} product={product} />)}
      </span>}
      <div role="status" aria-atomic="true" className={styles.status}>
        <strong>{title}</strong>
        <bdi dir="ltr">{count} / {COMPARISON_LIMIT}</bdi>
      </div>
      <button ref={clear} type="button" className={styles.clear} onClick={() => { setCollapsed(false); onClear(); }}>
        {ar ? "مسح الكل" : "Clear all"}
      </button>
      {ready && <button ref={toggle} type="button" className={styles.toggle}
        aria-controls={panelId} aria-expanded={open}
        aria-label={open ? (ar ? "طي المقارنة" : "Collapse comparison") : (ar ? "عرض المقارنة" : "Show comparison")}
        onClick={() => setCollapsed(!collapsed)}>
        <Icon name={open ? "minus" : "plus"} size={20} />
      </button>}
    </div>
    {ready && <div id={panelId} className={styles.matrix} hidden={!open} role="region" aria-label={title} tabIndex={0}>
      <table aria-label={text("compareTitle")} style={{ minWidth: count > 2 ? `calc(6rem + ${count * 7.5}rem)` : undefined }}>
        <thead><tr>
          <th scope="col">
            {ar ? "المنتج" : "Product"}
            {count > 2 && <span className={styles.hint} data-count={count}>{ar ? "مرّر" : "Swipe"} ↔</span>}
          </th>
          {products.map(product => <th key={product.id} scope="col">
            <div className={styles.product}>
              <Thumbnail product={product} />
              <LocalLink href={`/product-details/${product.id}`} title={product.title}><bdi>{product.title}</bdi></LocalLink>
              <button type="button" aria-label={`${text("remove")} ${product.title}`}
                onClick={() => {
                  clear.current?.focus({ preventScroll: true });
                  onRemove(product.id);
                }}>
                <Icon name="close" size={18} />
              </button>
            </div>
          </th>)}
        </tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.label}>
            <th scope="row">{row.label}</th>
            {row.values.map((value, index) => <td key={products[index].id}><bdi>{value}</bdi></td>)}
          </tr>)}
          {!rows.length && <tr><td colSpan={count + 1} className={styles.same}>
            {ar ? "المواصفات المتاحة متطابقة." : "All listed specifications match."}
          </td></tr>}
        </tbody>
      </table>
    </div>}
  </aside>;
}
