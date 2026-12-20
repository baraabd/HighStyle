import CommonLayout from "../../../../components/shop/common-layout";
import LocalLink from "../../../../components/LocalLink";
import useCustomer from "../../../../components/storefront/useCustomer";
import useStoreText from "../../../../components/storefront/useStoreText";

export default function Profile() {
  const { text, locale } = useStoreText();
  const { customer, ready } = useCustomer();
  return <CommonLayout title={text("account")}>
    <section className="hs-container hs-page-space hs-auth">
      <h1>{text("account")}</h1>
      {!ready ? <div role="status" className="hs-spinner" /> : !customer ?
        <LocalLink href={`/page/account/login?returnTo=/${locale}/page/account/profile`} className="hs-button">{text("signIn")}</LocalLink>
        : <div className="hs-card">
          <h2>{customer.firstname} {customer.lastname}</h2>
          <p><bdi>{customer.email}</bdi></p>
          <nav aria-label={text("account")} className="hs-confirmation-actions">
            <LocalLink className="hs-button" href="/page/account/orders">{text("orders")}</LocalLink>
            <LocalLink className="hs-button hs-button-outline" href="/page/account/wishlist">{text("wishlist")}</LocalLink>
            <LocalLink className="hs-text-button" href="/page/account/forget-pwd">{text("forgot")}</LocalLink>
          </nav>
        </div>}
    </section>
  </CommonLayout>;
}
