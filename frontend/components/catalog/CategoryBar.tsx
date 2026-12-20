import { useQuery } from "@apollo/client/react";
import { CATALOG_CATEGORIES } from "../../GraphQL/Queries/catalogQueries";
import { imageSource } from "../storefront/commerce";
import { showImageFallback } from "../storefront/ProductGallery";
import useStoreText from "../storefront/useStoreText";
import Icon from "../storefront/Icon";
import type { CatalogState } from "./catalogState";
import styles from "./Catalog.module.css";

type Props = {
  state: CatalogState;
  change: (patch: Partial<CatalogState>) => void;
};

export default function CategoryBar({ state, change }: Props) {
  const { text } = useStoreText();
  const digital = state.kind === "digital";
  const { data, error, loading, refetch, fetchMore } = useQuery(CATALOG_CATEGORIES, {
    variables: { digital, page: 1 },
  });
  const result = data?.catalogCategories;
  const items = result?.categories ?? [];

  return <div className={styles.categories} role="group" aria-label={text("categories")}>
    <button type="button" aria-pressed={!state.categoryId && !state.onSale}
      onClick={() => change({ categoryId: undefined, onSale: false })}>{text("allCategories")}</button>
    <button type="button" aria-pressed={state.onSale} className={styles.sale}
      onClick={() => change({ onSale: !state.onSale })}><Icon name="tag" size={16} />{text("offers")}</button>
    {items.map(item => <button type="button" key={item.id} aria-pressed={state.categoryId === item.id}
      onClick={() => change({ categoryId: item.id === state.categoryId ? undefined : item.id })}>
      {item.image && <img alt="" src={imageSource(item.image)} width="32" height="32" onError={showImageFallback} />}
      <bdi>{item.name}</bdi>
    </button>)}
    {error ? <button type="button" onClick={() => void refetch()}>{text("retry")}</button>
      : result && result.currentPage < result.totalPages && <button type="button" disabled={loading}
        onClick={() => void fetchMore({
          variables: { digital, page: result.currentPage + 1 },
          updateQuery(previous, { fetchMoreResult }) {
            const next = fetchMoreResult.catalogCategories;
            const combined = [...previous.catalogCategories.categories, ...next.categories];
            return { catalogCategories: { ...next, categories: Array.from(new Map(combined.map(item => [item.id, item])).values()) } };
          },
        })}>
        <Icon name="plus" size={16} />{text("moreCategories")}
      </button>}
  </div>;
}
