import CommonLayout from "../components/shop/common-layout";
import LocalLink from "../components/LocalLink";
import useStoreText from "../components/storefront/useStoreText";

export default function MissingPage() {
  const { text, locale } = useStoreText();
  return <CommonLayout title="404">
    <section className="hs-container hs-page-space hs-empty">
      <span className="hs-eyebrow">404</span>
      <h1>{locale === "ar" ? "الصفحة غير متاحة" : "Page unavailable"}</h1>
      <LocalLink href="/" className="hs-button">{text("backShop")}</LocalLink>
    </section>
  </CommonLayout>;
}
