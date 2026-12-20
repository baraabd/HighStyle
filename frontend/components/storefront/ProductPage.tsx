import type React from "react";
import Head from "next/head";
import { useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import { PRODUCT_BY_ID, type Product } from "../../GraphQL/Queries/productQueries";
import LocalLink from "../LocalLink";
import ProductSurface from "./ProductSurface";
import { localizePage } from "../../../API/shared/productPage";
import useStoreText from "./useStoreText";
import { validId } from "./checkoutRecovery";
import Icon from "./Icon";

export default function ProductPage({ children }: { children?: (product: Product) => React.ReactNode }) {
  const router = useRouter();
  const { text, locale } = useStoreText();
  const id = validId(router.query.id) ? router.query.id : "";
  const { data, loading: fetching, error, refetch } = useQuery(PRODUCT_BY_ID, {
    variables: { id }, skip: !id, fetchPolicy: "cache-and-network",
  });
  const source = data?.physicalProduct ?? data?.digitalProduct;
  const product = source && localizePage(source, locale);
  const loading = !router.isReady || fetching;
  return <section className="hs-container hs-page-space">
    <nav className="hs-breadcrumb" aria-label={text("shop")}><LocalLink href="/#collection">{text("shop")}</LocalLink><span aria-hidden="true">/</span><span>{product?.category?.name || text("description")}</span></nav>
    {error ? <div role="alert" className="hs-empty">
      <p>{text("loadError")}</p>
      <button className="hs-button" onClick={() => void refetch().catch(() => undefined)}>{text("retry")}</button>
    </div> : !product && loading ? <div className="hs-empty" role="status"><span className="hs-spinner" />{text("loadingProducts")}</div> : !product ? <div className="hs-empty"><Icon name="search" size={40} /><h1>{text("productMissing")}</h1><LocalLink href="/#collection" className="hs-button">{text("backShop")}</LocalLink></div> : <><Head><title>{product.title} | HighStyle</title><meta name="description" content={product.metaDescription || product.description?.slice(0, 160) || product.title} /></Head><ProductSurface product={product} />{children?.(product)}</>}
  </section>;
}
