import { useState } from "react";
import { useRouter } from "next/router";
import { useQuery } from "@apollo/client/react";
import CommonLayout from "../../../components/shop/common-layout";
import ProductCard from "../../../components/storefront/ProductCard";
import useAddToCart from "../../../components/storefront/useAddToCart";
import useStoreText from "../../../components/storefront/useStoreText";
import { validId } from "../../../components/storefront/checkoutRecovery";
import { discountedAmount } from "../../../components/storefront/commerce";
import { GET_CATEGORY_PRODUCTS } from "../../../GraphQL/Queries/productQueries";

type Sort = "featured" | "priceLow" | "priceHigh";

export default function ProductList() {
  const { query } = useRouter();
  const { text } = useStoreText();
  const id = validId(query.id) ? query.id : "";
  return <CommonLayout title={text("collection")}>
    {id ? <Category key={id} id={id} /> : <div className="hs-empty">{text("noResults")}</div>}
  </CommonLayout>;
}

function Category({ id }: { id: string }) {
  const { text, locale } = useStoreText();
  const { add, busyId, error: addError } = useAddToCart();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("featured");
  const { data, error, loading, refetch } = useQuery(GET_CATEGORY_PRODUCTS, {
    variables: { page, search, sort },
    notifyOnNetworkStatusChange: true,
  });

  // The public API pages physical and digital catalogs separately. Never issue
  // an unbounded walk to find a subcategory or imply that an empty page is final.
  const totalPages = Math.max(data?.physicalProducts?.totalPages ?? 0, data?.digitalProducts?.totalPages ?? 0);
  const products = [
    ...(data?.physicalProducts?.products ?? []),
    ...(data?.digitalProducts?.products ?? []),
  ].filter(product => product.subcategory?.id === id && product.status === "Available");
  if (sort !== "featured") {
    const direction = sort === "priceLow" ? 1 : -1;
    products.sort((a, b) => direction * ((discountedAmount(a) ?? 0) - (discountedAmount(b) ?? 0)));
  }

  return <section className="hs-container hs-catalog" aria-busy={loading}>
    <div className="hs-section-title"><h1>{products[0]?.subcategory?.name ?? text("collection")}</h1></div>
    <div className="hs-catalog-toolbar">
      <form className="hs-search" role="search" onSubmit={event => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get("query");
        setSearch(typeof value === "string" ? value.trim() : "");
        setPage(1);
      }}>
        <input type="search" name="query" maxLength={120} aria-label={text("search")} placeholder={text("searchPlaceholder")} />
        <button type="submit" aria-label={text("search")}>↵</button>
      </form>
      <label className="hs-sort">{text("sort")}
        <select value={sort} onChange={event => {
          const value = event.currentTarget.value;
          if (value === "featured" || value === "priceLow" || value === "priceHigh") {
            setSort(value);
            setPage(1);
          }
        }}>
          {["featured", "priceLow", "priceHigh"].map(value => <option key={value} value={value}>{text(value)}</option>)}
        </select>
      </label>
    </div>
    {addError && <p role="alert">{addError}</p>}
    {error ? <button className="hs-button" onClick={() => refetch()}>{text("retry")}</button> :
      loading ? <p role="status">{text("loadingProducts")}</p> :
      !products.length ? <p role="status">{totalPages > 1 ?
        (locale === "ar" ? "لا توجد نتائج في هذه الصفحة." : "No matches on this page.") : text("noResults")}</p> :
      <div className="hs-product-grid">{products.map(product =>
        <ProductCard key={product.id} product={product}
          kind={product.__typename === "DigitalProduct" ? "digital" : "physical"} add={add} busyId={busyId} />
      )}</div>}
    {(totalPages > 1 || page > 1) && <nav className="hs-pagination" aria-label={text("page")}>
      <button className="hs-button hs-button-outline" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>{text("previous")}</button>
      <span>{text("page")} {page} {text("of")} {totalPages}</span>
      <button className="hs-button hs-button-outline" disabled={loading || page >= totalPages} onClick={() => setPage(page + 1)}>{text("next")}</button>
    </nav>}
  </section>;
}
