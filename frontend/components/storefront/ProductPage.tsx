import { useEffect, type ReactNode } from "react";
import { useExperience } from "./Experience";
import { productFacts } from "./productDetails";
import BuyerSummary from "./BuyerSummary";
import css from "./productDetails.module.css";
import Head from "next/head";
import { useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import { PRODUCT_BY_ID, type Product } from "../../GraphQL/Queries/productQueries";
import LocalLink from "../LocalLink";
import ProductPurchase from "./ProductPurchase";
import useStoreText from "./useStoreText";
import { validId } from "./checkoutRecovery";
import ProductGallery from "./ProductGallery";
import Icon from "./Icon";

export default function ProductPage({ children }: { children?: (product: Product) => ReactNode }) {
  const router = useRouter();
  const { text, locale } = useStoreText();
  const { enabled, track } = useExperience();
  const id = validId(router.query.id) ? router.query.id : "";
  const { data, loading: fetching, error, refetch } = useQuery(PRODUCT_BY_ID, {
    variables: { id }, skip: !id, fetchPolicy: "cache-and-network",
  });
  const product = data?.physicalProduct ?? data?.digitalProduct;
  const loading = !router.isReady || fetching;
  useEffect(() => {
    if (error) track("product_error");
    else if (product?.id) track("product_view");
  }, [product?.id, error, track]);
  const facts = productFacts(enabled ? product?.tags : null, locale);
  return <section className={enabled ? "hs-container hs-page-space " + css.page : "hs-container hs-page-space"}>
    <nav className="hs-breadcrumb" aria-label={text("shop")}>
      <LocalLink href="/#collection">{text("shop")}</LocalLink>
      <span aria-hidden="true">/</span><span>{product?.category?.name || text("description")}</span>
    </nav>
    {error ? <div role="alert" className="hs-empty">
      <p>{text("loadError")}</p>
      <button className="hs-button" onClick={() => void refetch().catch(() => undefined)}>{text("retry")}</button>
    </div> : !product && loading ? <div className="hs-empty" role="status">
      <span className="hs-spinner" />{text("loadingProducts")}
    </div> : !product ? <div className="hs-empty">
      <Icon name="search" size={40} />
      <h1>{text("productMissing")}</h1>
      <LocalLink href="/#collection" className="hs-button">{text("backShop")}</LocalLink>
    </div> : <>
      <Head>
        <title>{product.title} | HighStyle</title>
        <meta name="description" content={product.metaDescription || product.description?.slice(0, 160) || product.title} />
      </Head>
      <div className="hs-detail-grid">
        <ProductGallery key={"gallery-" + product.id} title={product.title} images={product.images}
          discount={product.discount} model={facts.model} />
        <ProductPurchase key={product.id} item={product} facts={facts} />
      </div>
      {enabled && <BuyerSummary key={product.id} product={product} />}
      {children?.(product)}
    </>}
  </section>;
}
