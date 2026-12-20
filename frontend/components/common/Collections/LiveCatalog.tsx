import { useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import { catalogDocuments } from "../../../GraphQL/Queries/catalogQueries";
import type { ProductKind } from "../../../GraphQL/Queries/productQueries";
import { catalogParams, readCatalog, sortKeys, updateCatalog, type CatalogState } from "../../catalog/catalogState";
import CategoryBar from "../../catalog/CategoryBar";
import FilterDialog from "../../catalog/FilterDialog";
import ActiveFilters from "../../catalog/ActiveFilters";
import styles from "../../catalog/Catalog.module.css";
import ProductCard from "../../storefront/ProductCard";
import useAddToCart from "../../storefront/useAddToCart";
import useStoreText from "../../storefront/useStoreText";
import Icon from "../../storefront/Icon";

type Props = {
  home?: boolean;
  subcategory?: { id: string; kind: ProductKind; name: string };
};

export default function LiveCatalog({ home, subcategory }: Props) {
  const router = useRouter();
  const { text, locale } = useStoreText();
  const { add, busyId, error: addError } = useAddToCart();
  const state = readCatalog(router.query);
  if (subcategory) {
    state.kind = subcategory.kind;
    state.categoryId = undefined;
  }
  const { kind, ...variables } = state;
  const { data, loading, error, refetch } = useQuery(catalogDocuments[kind], {
    variables: { ...variables, subcategoryId: subcategory?.id },
    skip: !router.isReady,
    fetchPolicy: "cache-and-network",
  });
  const result = data?.results;
  const products = result?.products ?? [];
  const pending = !router.isReady || loading;
  const Heading = home ? "h2" : "h1";
  const title = state.search ? text("resultsTitle") : subcategory?.name ?? text(state.onSale ? "offers" : "featuredCollection");

  function change(patch: Partial<CatalogState>) {
    const next = updateCatalog(state, patch);
    const query = { lng: locale, ...(subcategory && { id: subcategory.id }), ...catalogParams(next) };
    void router.push({ pathname: router.pathname, query, hash: "collection" }, undefined, {
      shallow: true, scroll: false,
    }).then(changed => {
      if (changed) document.getElementById("collection")?.scrollIntoView({ block: "start" });
    });
  }

  return <section id="collection" aria-labelledby="catalog-title" className={`hs-container ${styles.catalog}`}>
    <div className={styles.toolbar}>
      <div className={styles.title}>
        <Heading id="catalog-title">{title}</Heading>
        <span role="status">{result && <>{result.total}<span className="hs-visually-hidden"> {text("productsLabel")}</span></>}</span>
      </div>
      {!subcategory && <div className={styles.kinds}>
        {(["physical", "digital"] as const).map(value =>
          <button key={value} type="button" aria-pressed={kind === value} onClick={() => change({ kind: value })}>
            {text(`${value}Short`)}
          </button>)}
      </div>}
      <div className={styles.tools}>
        <FilterDialog filters={state} apply={change} />
        <label className={styles.sort}>
          <Icon name="sort" size={19} />
          <span className="hs-visually-hidden">{text("sort")}</span>
          <select value={state.sort} onChange={event => {
            const sort = sortKeys.find(key => key === event.target.value);
            if (sort) change({ sort });
          }}>
            {sortKeys.map(sort => <option key={sort} value={sort}>{text(sort)}</option>)}
          </select>
          <Icon name="down" size={16} />
        </label>
      </div>
    </div>
    {!subcategory && router.isReady && <CategoryBar state={state} change={change} />}
    <ActiveFilters state={state} change={change} />
    {error ? <div className="hs-empty" role="alert">
      <p>{text("loadError")}</p>
      <button className="hs-button" type="button" onClick={() => void refetch()}>{text("retry")}</button>
    </div> : pending && !result ? <div className={styles.grid} role="status">
      <span className="hs-visually-hidden">{text("loadingProducts")}</span>
      {[0, 1, 2, 3].map(key => <div key={key} className={styles.placeholder} />)}
    </div> : products.length ? <div className={styles.grid} aria-busy={pending}>
      {products.map(product => <ProductCard key={product.id} product={product} kind={kind} add={add} busyId={busyId} error={addError} />)}
    </div> : <p className="hs-empty" role="status">{text("noResults")}</p>}
    {result && (result.totalPages > 1 || state.page > 1) && <nav className={styles.paging} aria-label={text("page")}>
      <button type="button" disabled={pending || state.page <= 1}
        onClick={() => change({ page: Math.max(1, Math.min(state.page - 1, result.totalPages)) })}>{text("previous")}</button>
      <span>{text("page")} {state.page} {text("of")} {result.totalPages}</span>
      <button type="button" disabled={pending || state.page >= result.totalPages}
        onClick={() => change({ page: state.page + 1 })}>{text("next")}</button>
    </nav>}
  </section>;
}
