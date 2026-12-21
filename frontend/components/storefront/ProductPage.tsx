import type React from "react";
import Head from "next/head";
import { useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import { PRODUCT_BY_ID, type Product } from "../../GraphQL/Queries/productQueries";
import LocalLink from "../LocalLink";
import ProductPurchase from "./ProductPurchase";
import useStoreText from "./useStoreText";
import { validId } from "./checkoutRecovery";
import ProductGallery from "./ProductGallery";
import useVisibleRefresh from "./useVisibleRefresh";
import Icon from "./Icon";

export default function ProductPage({ children }: { children?: (product: Product) => React.ReactNode }) {
  const router = useRouter();
  const { text } = useStoreText();
  const id = validId(router.query.id) ? router.query.id : "";
  const detail = useQuery(PRODUCT_BY_ID, {
    variables: { id }, skip: !id, fetchPolicy: "cache-and-network",
  });
  const { data, loading: fetching, error, refetch } = detail;
  useVisibleRefresh(detail, Boolean(data?.physicalProduct?.cjCountryCode), 60_000);
  const product = data?.physicalProduct ?? data?.digitalProduct;
  const loading = !router.isReady || fetching;
  return <section className="hs-container hs-page-space">
    <nav className="hs-breadcrumb" aria-label={text("shop")}><LocalLink href="/#collection">{text("shop")}</LocalLink><span aria-hidden="true">/</span><span>{product?.category?.name || text("description")}</span></nav>
    {error ? <div role="alert" className="hs-empty">
      <p>{text("loadError")}</p>
      <button className="hs-button" onClick={() => void refetch().catch(() => undefined)}>{text("retry")}</button>
    </div> : !product && loading ? <div className="hs-empty" role="status"><span className="hs-spinner" />{text("loadingProducts")}</div> : !product ? <div className="hs-empty"><Icon name="search" size={40} /><h1>{text("productMissing")}</h1><LocalLink href="/#collection" className="hs-button">{text("backShop")}</LocalLink></div> : <><Head><title>{product.title} | HighStyle</title><meta name="description" content={product.metaDescription || product.description?.slice(0, 160) || product.title} /></Head><div className="hs-detail-grid"><ProductGallery key={`gallery-${product.id}`} title={product.title} images={product.images} discount={product.discount} /><ProductPurchase key={product.id} item={product} /></div>{children?.(product)}</>}
  </section>;
}
