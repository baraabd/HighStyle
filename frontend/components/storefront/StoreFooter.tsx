import LocalLink from "../LocalLink";
import useStoreText from "./useStoreText";
import useCustomer from "./useCustomer";
import Icon from "./Icon";
import HighStyleMark from "./HighStyleMark";

export default function StoreFooter() {
  const { customer } = useCustomer();
  const { text } = useStoreText();
  return <footer className="hs-footer">
    <div className="hs-container hs-footer-grid">
      <div><HighStyleMark /><p>{text("footerTagline")}</p></div>
      <nav aria-label={text("shop")}><LocalLink href="/#collection">{text("shop")}</LocalLink><LocalLink href="/page/account/cart">{text("bag")}</LocalLink><LocalLink href="/page/account/orders">{text("orders")}</LocalLink><LocalLink href={customer ? "/page/account/profile" : "/page/account/login"}>{text("account")}</LocalLink></nav>
      <p className="hs-footer-note">{text("footerNote")}</p>
    </div>
    <div className="hs-container hs-footer-bottom"><span>© {new Date().getFullYear()} HighStyle. {text("rights")}</span><a href="#top">{text("backTop")} <Icon name="arrow" size={18} /></a></div>
  </footer>;
}
