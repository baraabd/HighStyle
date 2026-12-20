import CommonLayout from "../../../../components/shop/common-layout";
import LocalLink from "../../../../components/LocalLink";
import useStoreText from "../../../../components/storefront/useStoreText";

export default function Contact() {
  const { text, locale } = useStoreText();
  const ar = locale === "ar";
  const title = ar ? "المساعدة في الطلبات" : "Order support";
  return <CommonLayout title={title}>
    <section className="hs-container hs-page-space hs-confirmation">
      <div className="hs-page-heading"><h1>{title}</h1>
        <p>{ar ? "يمكنك مراجعة حالة الدفع والتوصيل من تفاصيل طلبك. احتفظ برقم الطلب عند التواصل مع المتجر." :
          "Check payment and delivery in your order details. Keep the order reference handy when contacting the store."}</p>
      </div>
      <nav className="hs-confirmation-actions">
        <LocalLink href="/page/account/orders" className="hs-button">{text("orders")}</LocalLink>
        <LocalLink href="/page/faq" className="hs-button hs-button-outline">{ar ? "الأسئلة الشائعة" : "FAQ"}</LocalLink>
      </nav>
    </section>
  </CommonLayout>;
}
