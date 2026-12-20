import Head from "next/head";
import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { isPreviewProduct, pairedOrigin, previewReady, previewUpdate, type PreviewProduct } from "../../../shared/productPreview";
import ProductSurface from "../../components/storefront/ProductSurface";
import useStoreText from "../../components/storefront/useStoreText";

export default function MerchantPreview() {
  const router = useRouter();
  const { locale, text } = useStoreText();
  const [product, setProduct] = useState<PreviewProduct | null>(null);
  useEffect(() => {
    if (!router.isReady || window.parent === window) return;
    const merchant = pairedOrigin(process.env.NEXT_PUBLIC_MERCHANT_ORIGIN, window.location.origin, 3001);
    if (!merchant) return;
    function receive(event: MessageEvent<unknown>) {
      if (event.source !== window.parent || event.origin !== merchant) return;
      const data = event.data;
      if (data && typeof data === "object" && "type" in data && data.type === previewUpdate &&
          "product" in data && isPreviewProduct(data.product)) setProduct(data.product);
    }
    window.addEventListener("message", receive);
    window.parent.postMessage({ type: previewReady, locale }, merchant);
    return () => window.removeEventListener("message", receive);
  }, [router.isReady, locale]);

  return <main className="hs-container hs-page-space" dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
    <Head><meta name="robots" content="noindex,nofollow" /></Head>
    {product ? <>
      <div className="hs-breadcrumb"><span>{text("shop")}</span><span>/</span>
        <span>{product.category?.name || text("description")}</span></div>
      <ProductSurface product={{ ...product, __typename: "PhysicalProduct" }} preview />
    </> : <p role="status">{locale === "ar" ? "بانتظار معاينة التاجر" : "Waiting for merchant preview"}</p>}
  </main>;
}
