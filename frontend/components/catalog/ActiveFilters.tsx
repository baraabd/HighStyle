import { formatMoney } from "../storefront/commerce";
import Icon from "../storefront/Icon";
import useStoreText from "../storefront/useStoreText";
import { initialCatalog, type CatalogState } from "./catalogState";
import styles from "./Catalog.module.css";

type Props = { state: CatalogState; change: (patch: Partial<CatalogState>) => void };

export default function ActiveFilters({ state, change }: Props) {
  const { text, locale } = useStoreText();
  const filters: [string, Partial<CatalogState>][] = [];
  if (state.search) filters.push([state.search, { search: "" }]);
  if (state.categoryId) filters.push([text("category"), { categoryId: undefined }]);
  if (state.minPrice !== undefined) filters.push([`${text("minLabel")} ${formatMoney(state.minPrice, locale)}`, { minPrice: undefined }]);
  if (state.maxPrice !== undefined) filters.push([`${text("maxLabel")} ${formatMoney(state.maxPrice, locale)}`, { maxPrice: undefined }]);
  if (state.minRating) filters.push([`${state.minRating} ★ ${state.minRating < 5 ? text("andUp") : ""}`, { minRating: undefined }]);
  if (state.inStock) filters.push([text("inStock"), { inStock: false }]);
  if (state.onSale) filters.push([text("offers"), { onSale: false }]);
  if (!filters.length) return null;
  return <div className={styles.chips}>
    {filters.map(([label, patch]) => <button key={Object.keys(patch)[0]} type="button" onClick={() => change(patch)}>
      <bdi>{label}</bdi><Icon name="close" size={15} />
    </button>)}
    <button type="button" className={styles.reset} data-testid="clear-filters" onClick={() => change({
      ...initialCatalog, kind: state.kind, categoryId: undefined, minPrice: undefined, maxPrice: undefined, minRating: undefined,
    })}>{text("clear")}</button>
  </div>;
}
