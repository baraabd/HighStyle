import { useEffect, useMemo, useState } from "react";
import { discoveryQuery, emptyDiscovery, searchLimit } from "../../../../API/shared/catalogDiscovery.ts";
import { useExperience } from "../../storefront/Experience";
import DiscoveryBar, { type Selection } from "./DiscoveryBar";
import css from "./discovery.module.css";
import type { Catalog, ProductKind } from "../../../GraphQL/Queries/productQueries";
import { gql, type TypedDocumentNode } from "@apollo/client";
import { useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import ProductCard from "../../storefront/ProductCard";
import useAddToCart from "../../storefront/useAddToCart";
import useStoreText from "../../storefront/useStoreText";
import Icon from "../../storefront/Icon";

type Filter = { page: number; search: string; sort: string; inStock: boolean };
type CatalogResult = { physicalProducts?: Catalog | null; digitalProducts?: Catalog | null };
type CatalogDocument = TypedDocumentNode<CatalogResult, Filter>;

const PHYSICAL_CATALOG: CatalogDocument = gql`
  query StorePhysicalCatalog($page: Int!, $search: String, $sort: CatalogSort, $inStock: Boolean) {
    physicalProducts(pagination: { page: $page, limit: 12 }, search: $search, sort: $sort, inStock: $inStock) {
      products { id title description price discount availableQuantity status images colors sizes tags category { id name } }
      currentPage totalPages total
    }
  }
`;
const DIGITAL_CATALOG: CatalogDocument = gql`
  query StoreDigitalCatalog($page: Int!, $search: String, $sort: CatalogSort, $inStock: Boolean) {
    digitalProducts(pagination: { page: $page, limit: 12 }, search: $search, sort: $sort, inStock: $inStock) {
      products { id title description price discount status images compatibility category { id name } }
      currentPage totalPages total
    }
  }
`;

type CatalogProps = { kind?: ProductKind; title?: string; showKinds?: boolean };

export default function LiveCatalog({ kind = "physical", title, showKinds = false }: CatalogProps) {
  const [selectedKind, setSelectedKind] = useState(kind);
  const [cursor, setCursor] = useState({ filter: "", page: 1 });
  const [inStock, setInStock] = useState(false);
  const [scores, setScores] = useState<Map<string, number> | null>(null);
  const [revision, resetBar] = useState(0);
  const { text, locale } = useStoreText();
  const { enabled, track } = useExperience();
  const router = useRouter();
  const phrase = typeof router.query.q === "string" ? router.query.q.trim().slice(0, searchLimit) : "";
  const scope = JSON.stringify([phrase, selectedKind, enabled, revision]);
  const [saved, save] = useState<{ scope: string; selection: Selection } | null>(null);
  const selection = saved?.scope === scope ? saved.selection : {
    ...emptyDiscovery, phrase, sort: "featured", region: "",
  };
  const search = discoveryQuery(selection, selectedKind === "physical");
  const sort = selection.sort === "fastest" ? "featured" : selection.sort;
  function reset() {
    setInStock(false);
    setScores(null);
    save(null);
    resetBar(previous => previous + 1);
    setCursor({ filter: "", page: 1 });
    if (phrase) {
      const query = { ...router.query };
      delete query.q;
      void router.replace({ pathname: router.pathname, query, hash: "collection" }, undefined, { shallow: true, scroll: false });
    }
  }
  // Derive the new page before the query, so changing a filter never requests
  // a stale page first and then requests page one from an effect.
  const filter = JSON.stringify([selectedKind, search, sort, inStock]);
  const page = cursor.filter === filter ? cursor.page : 1;
  const { data, loading, error, refetch } = useQuery(selectedKind === "digital" ? DIGITAL_CATALOG : PHYSICAL_CATALOG, { variables: { page, search, sort, inStock }, fetchPolicy: "cache-and-network", notifyOnNetworkStatusChange: true });
  const { add, busyId, error: addError } = useAddToCart();
  const result = selectedKind === "digital" ? data?.digitalProducts : data?.physicalProducts;
  const products = useMemo(() => (result?.products ?? []).filter(product => product.status === "Available"), [result?.products]);
  const visible = enabled && scores?.size ? [...products].sort((a, b) =>
    (scores.get(a.id) ?? Infinity) - (scores.get(b.id) ?? Infinity)) : products;
  useEffect(() => {
    if (loading) return;
    if (error) track("catalog_error");
    else if (result) track("catalog_result", result.total);
  }, [loading, error, result, track]);
  const changePage = (next: number) => { setCursor({ filter, page: next }); document.getElementById("collection")?.scrollIntoView({ block: "start" }); };
  return <section id="collection" className="hs-catalog hs-container" aria-labelledby="collection-heading" aria-busy={loading}>
    <div className="hs-section-title"><div><span className="hs-eyebrow">HIGHSTYLE / {selectedKind === "digital" ? "DIGITAL" : "THE EDIT"}</span><h2 id="collection-heading">{title || text("collection")}</h2><p>{text("collectionBody")}</p></div><span className="hs-collection-mark" aria-hidden="true">HS</span></div>
    {enabled && <DiscoveryBar key={scope} physical={selectedKind === "physical"} products={products}
      initial={selection} onApply={next => save({ scope, selection: next })} onReset={reset} onRank={setScores} />}
    <div className="hs-catalog-toolbar">
      {showKinds && <div className="hs-pills" role="group" aria-label={text("shop")}><button type="button" aria-pressed={selectedKind === "physical"} onClick={() => setSelectedKind("physical")}>{text("physical")}</button><button type="button" aria-pressed={selectedKind === "digital"} onClick={() => setSelectedKind("digital")}>{text("digital")}</button></div>}
      <div className="hs-catalog-filters">
        <label className="hs-checkbox"><input type="checkbox" checked={inStock} onChange={event => setInStock(event.target.checked)} />{text("available")}</label>
        {enabled ? <span className={css.count} role="status">{!loading && !error && <>
          {locale === "ar" ? "عدد النتائج" : "Results"} · {result?.total ?? 0}
        </>}</span> : <label className="hs-sort">
          <span className="hs-visually-hidden">{text("sort")}</span>
          <select value={sort} onChange={event => save({ scope, selection: { ...selection, sort: event.target.value } })}>
            {["featured", "priceLow", "priceHigh", "name"].map(value => <option key={value} value={value}>{text(value)}</option>)}
          </select>
        </label>}
      </div>
    </div>
    {!enabled && search && <div className="hs-search-summary"><span><Icon name="search" size={18} /> “{search}” · {result?.total || 0} {text("results")}</span><button type="button" className="hs-text-button" onClick={reset}>{text("clear")}<Icon name="close" size={16} /></button></div>}
    {addError && <p className="hs-notice hs-notice-error" role="alert">{addError}</p>}
    {error && <div className="hs-empty" role="alert"><Icon name="info" size={32} /><p>{text("loadError")}</p><button type="button" className="hs-button hs-button-outline" onClick={() => void refetch().catch(() => undefined)}>{text("retry")}</button></div>}
    {loading && !data && <div className="hs-product-grid" role="status" aria-label={text("loadingProducts")}>{Array.from({ length: 4 }, (_, index) => <div className="hs-skeleton-card" key={index}><div /><span /><span /></div>)}</div>}
    {!loading && !error && visible.length === 0 && <div className="hs-empty"><Icon name="search" size={36} /><h3>{search || inStock ? text("noResults") : text("emptyCatalog")}</h3>{(search || inStock) && <button type="button" className="hs-button hs-button-outline" onClick={reset}>{text("clear")}</button>}</div>}
    {!error && visible.length > 0 && <div className="hs-product-grid">{visible.map(product => <ProductCard key={product.id} product={product} kind={selectedKind} region={selection.region} add={add} busyId={busyId} />)}</div>}
    {!error && result && result.totalPages > 1 && <nav className="hs-pagination" aria-label={text("page")}><button type="button" className="hs-button hs-button-outline" disabled={loading || page <= 1} onClick={() => changePage(page - 1)}>{text("previous")}</button><span>{text("page")} {page} {text("of")} {result.totalPages}</span><button type="button" className="hs-button hs-button-outline" disabled={loading || page >= result.totalPages} onClick={() => changePage(page + 1)}>{text("next")}</button></nav>}
  </section>;
}
