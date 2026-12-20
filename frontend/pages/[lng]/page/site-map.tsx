import CommonLayout from "../../../components/shop/common-layout";
import LocalLink from "../../../components/LocalLink";
import useStoreText from "../../../components/storefront/useStoreText";

export default function SiteMap() {
  const { text, locale } = useStoreText();
  const ar = locale === "ar";
  const title = ar ? "خريطة الموقع" : "Site map";
  const links = [
    ["/shop", text("shop")],
    ["/page/compare", text("compareTitle")],
    ["/page/account/wishlist", text("wishlist")],
    ["/page/account/cart", text("bag")],
    ["/page/account/orders", text("orders")],
    ["/page/account/profile", text("account")],
    ["/page/account/login", text("signIn")],
    ["/page/account/register", text("createAccount")],
    ["/page/account/forget-pwd", text("forgot")],
    ["/page/about-us", ar ? "عن المتجر" : "About HighStyle"],
    ["/page/account/contact", ar ? "تواصل معنا" : "Contact"],
    ["/page/faq", ar ? "الأسئلة الشائعة" : "FAQ"],
    ["/page/vendor/become-vendor", ar ? "بوابة التاجر" : "Merchant portal"],
  ];
  if (process.env.NEXT_PUBLIC_GULF_ENABLED === "true") links.push(["/gulf", ar ? "مختارات الخليج" : "Gulf edit"]);

  return <CommonLayout title={title}>
    <section className="hs-container hs-page-space hs-confirmation">
      <div className="hs-page-heading"><h1>{title}</h1></div>
      <nav className="hs-form-grid" aria-label={title}>
        {links.map(([href, label]) => <LocalLink key={href} href={href} className="hs-button hs-button-outline">{label}</LocalLink>)}
      </nav>
    </section>
  </CommonLayout>;
}
