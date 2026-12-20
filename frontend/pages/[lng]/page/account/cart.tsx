import CommonLayout from "../../../../components/shop/common-layout";
import LocalLink from "../../../../components/LocalLink";
import Icon from "../../../../components/storefront/Icon";
import useStoreText from "../../../../components/storefront/useStoreText";
import useCustomer from "../../../../components/storefront/useCustomer";
import CartView from "../../../../components/cart/CartView";

export default function CartPage() {
  const { customer, ready } = useCustomer();
  const { text, locale } = useStoreText();
  const returnTo = encodeURIComponent("/" + locale + "/page/account/cart");
  return <CommonLayout title={text("bag")}>
    {!ready ? <div className="hs-empty" role="status">{text("bag")}…</div>
      : customer ? <CartView key={customer.id} customerId={customer.id} />
      : <section className="hs-container hs-empty hs-page-space">
        <Icon name="bag" size={48} /><h1>{text("signInBag")}</h1><p>{text("signInBagBody")}</p>
        <LocalLink href={"/page/account/login?returnTo=" + returnTo} className="hs-button">
          {text("signIn")}<Icon name="arrow" />
        </LocalLink>
      </section>}
  </CommonLayout>;
}
