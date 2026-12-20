import { useState } from "react";
import { useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import type { DiscoveryFilters } from "../../../../API/shared/discovery";
import { DISCOVER_CATALOG } from "../../../GraphQL/Queries/discoveryQueries";
import type { Product, ProductKind } from "../../storefront/commerce";
import ProductCard from "../../storefront/ProductCard";
import useAddToCart from "../../storefront/useAddToCart";
import useStoreText from "../../storefront/useStoreText";
import Icon from "../../storefront/Icon";
import CatalogSearch from "../../storefront/discovery/CatalogSearch";
import ComparisonBar from "../../storefront/discovery/ComparisonBar";
import { COMPARISON_LIMIT } from "../../storefront/discovery/comparison";
import { parseIntent } from "../../storefront/discovery/parseIntent";
import { explain } from "../../storefront/discovery/filterLabels";
import styles from "../../storefront/discovery/discovery.module.css";

type CatalogProps = { kind?: ProductKind; title?: string; showKinds?: boolean; subcategoryId?: string };

function digitalFilters({ terms, excluded, minPrice, maxPrice, below }: DiscoveryFilters): DiscoveryFilters {
  return Object.fromEntries(Object.entries({ terms, excluded, minPrice, maxPrice, below }).filter(([, value]) => value != null));
}

export default function LiveCatalog({ kind = "physical", title, showKinds = false, subcategoryId }: CatalogProps) {
  const { text, locale } = useStoreText();
  const ar = locale === "ar";
  const router = useRouter();
  const query = typeof router.query.q === "string" ? router.query.q.trim().slice(0, 120) : "";
  const [selectedKind, setSelectedKind] = useState(kind);
  const [selection, setSelection] = useState<Product[]>([]);
  const [manual, setManual] = useState<{ query: string; filters: DiscoveryFilters }>();
  const [cursor, setCursor] = useState({ filter: "", page: 1 });
  const [sort, setSort] = useState("featured");
  const [inStock, setInStock] = useState(false);
  const physical = selectedKind === "physical";
  const intent = manual?.query === query ? manual.filters : parseIntent(query);
  const filters = physical ? intent : digitalFilters(intent);
  const searching = Object.keys(filters).length > 0;
  const filter = JSON.stringify([selectedKind, filters, sort, inStock, subcategoryId]);
  const page = cursor.filter === filter ? cursor.page : 1;
  const { data, loading, error, refetch } = useQuery(DISCOVER_CATALOG, {
    variables: { page, filters, sort, inStock, subcategoryId, kind: physical ? "Physical" : "Digital" },
    skip: !router.isReady, fetchPolicy: "cache-and-network", notifyOnNetworkStatusChange: true,
  });
  const { add, busyId, error: addError } = useAddToCart();
  const result = data?.discoverCatalog;
  const hits = result?.hits ?? [];
  const alternatives = hits.some(hit => hit.relaxed.length || hit.missingTerms.length);

  function search(phrase: string) {
    setManual(undefined);
    const params = { ...router.query };
    if (phrase) params.q = phrase;
    else delete params.q;
    void router.replace({ pathname: router.pathname, query: params, hash: "collection" }, undefined, { shallow: true, scroll: false });
  }
  function clear() {
    setInStock(false);
    setSort("featured");
    search("");
  }
  function changePage(next: number) {
    setCursor({ filter, page: next });
    document.getElementById("collection")?.scrollIntoView({ block: "start" });
  }
  function toggle(product: Product) {
    setSelection(previous => previous.some(item => item.id === product.id)
      ? previous.filter(item => item.id !== product.id)
      : previous.length < COMPARISON_LIMIT ? [...previous, product] : previous);
  }
  const busy = loading || !router.isReady;
  return <section id="collection" className={`hs-container ${styles.catalog}`} aria-labelledby="collection-heading" aria-busy={busy}>
    <div className={styles.heading}>
      <div>
        <span dir="ltr">HIGHSTYLE / {physical ? "THE EDIT" : "DIGITAL"}</span>
        <h2 id="collection-heading">{title || text("collection")}</h2>
      </div>
      {showKinds && <div role="group" aria-label={text("shop")}>
        {(["physical", "digital"] as const).map(key => <button key={key} type="button" aria-pressed={selectedKind === key}
          onClick={() => { if (key !== selectedKind) { setSelectedKind(key); setSelection([]); } }}>{text(key)}</button>)}
      </div>}
    </div>
    <CatalogSearch filters={filters} physical={physical} query={query} onSearch={search} onClear={clear}
      onApply={next => Object.keys(next).length ? setManual({ query, filters: next }) : search("")} />
    <div className={styles.toolbar}>
      <strong role="status" aria-atomic="true">{busy ? text("loadingProducts") :
        alternatives ? (ar ? "أقرب البدائل" : "Closest alternatives") :
        (ar ? "النتائج" : "Results")} {!busy && result && <bdi>{result.total}</bdi>}</strong>
      {physical && <label className={styles.check}>
        <input type="checkbox" checked={searching || inStock} disabled={searching}
          onChange={event => setInStock(event.target.checked)} />{text("available")}
      </label>}
      <select aria-label={text("sort")} value={sort} onChange={event => setSort(event.target.value)}>
        {["featured", "priceLow", "priceHigh", "name"].map(value =>
          <option key={value} value={value}>{value === "featured" && searching ? (ar ? "الأقرب لبحثك" : "Best match") : text(value)}</option>)}
      </select>
    </div>
    {alternatives && <p className={styles.alternatives}><Icon name="info" size={19} />
      {ar ? "لم نجد تطابقًا تامًا. يوضّح كل منتج ما يختلف عن طلبك." : "No exact matches. See what differs on each available item."}</p>}
    {addError && <p className="hs-notice hs-notice-error" role="alert">{addError}</p>}
    {error ? <div className="hs-empty" role="alert"><Icon name="info" size={32} /><p>{text("loadError")}</p>
      <button type="button" className="hs-button hs-button-outline" onClick={() => refetch()}>{text("retry")}</button></div>
      : busy && !data ? <div className="hs-product-grid" aria-hidden="true">
        {[1, 2, 3, 4].map(index => <div className="hs-skeleton-card" key={index}><div /><span /><span /></div>)}</div>
      : !hits.length ? <div className="hs-empty"><Icon name="search" size={36} />
        <h3>{searching || inStock ? text("noResults") : text("emptyCatalog")}</h3>
        {(searching || inStock) && <button type="button" className="hs-button hs-button-outline" onClick={clear}>{text("clear")}</button>}</div>
      : <div className={`hs-product-grid ${styles.grid}`}>{hits.map(hit => {
        const product = { ...hit.product, repurchaseRate: hit.repurchaseRate };
        return <ProductCard key={product.id} product={product} kind={selectedKind} add={add} busyId={busyId}
          reasons={explain(hit, filters, locale)}
          compare={{ selected: selection.some(item => item.id === product.id), full: selection.length >= COMPARISON_LIMIT, toggle }} />;
      })}</div>}
    {!error && result && result.totalPages > 1 && <nav className="hs-pagination" aria-label={text("page")}>
      <button type="button" className="hs-button hs-button-outline" disabled={busy || page <= 1} onClick={() => changePage(page - 1)}>{text("previous")}</button>
      <span>{page} {text("of")} {result.totalPages}</span>
      <button type="button" className="hs-button hs-button-outline" disabled={busy || page >= result.totalPages} onClick={() => changePage(page + 1)}>{text("next")}</button>
    </nav>}
    <ComparisonBar key={selectedKind} products={selection} kind={selectedKind}
      onRemove={id => setSelection(previous => previous.filter(product => product.id !== id))} onClear={() => setSelection([])} />
  </section>;
}
