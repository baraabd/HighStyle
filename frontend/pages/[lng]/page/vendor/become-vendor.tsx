import CommonLayout from "../../../../components/shop/common-layout";
import LocalLink from "../../../../components/LocalLink";
import useStoreText from "../../../../components/storefront/useStoreText";
import { merchantPortalHref } from "../../../../components/storefront/commerce";

export default function MerchantPortal() {
  const { locale, text } = useStoreText();
  const href = merchantPortalHref(locale);
  const title = locale === "ar" ? "بوابة التاجر" : "Merchant portal";
  return <CommonLayout title={title}>
    <section className="hs-container hs-empty hs-page-space">
      <h1>{title}</h1>
      {href ? <a className="hs-button" href={href}>{text("signIn")}</a> : <p>
        {locale === "ar" ? "بوابة التاجر غير متاحة حاليًا." : "The merchant portal is currently unavailable."}
      </p>}
      <LocalLink className="hs-text-button" href="/shop">{text("backShop")}</LocalLink>
    </section>
  </CommonLayout>;
}
