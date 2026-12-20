import { useEffect, useRef } from "react";
import { useApolloClient, useMutation, useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import LocalLink from "../LocalLink";
import { isLocale, merchantPortalHref, supportedLocales } from "./commerce";
import { GET_CART, cartQuantity } from "../../GraphQL/Queries/cartQueries";
import { LOGOUT_USER } from "../../GraphQL/Mutations/authMutations";
import useCustomer, { CART_CHANGED, CUSTOMER_CHANGED } from "./useCustomer";
import useStoreText from "./useStoreText";
import Icon from "./Icon";
import InstantSearch from "../catalog/InstantSearch";
import HighStyleMark from "./HighStyleMark";

export default function StoreHeader() {
  const { text, locale } = useStoreText();
  const gulfLink = process.env.NEXT_PUBLIC_GULF_ENABLED === "true"
    ? <LocalLink href="/gulf">{locale === "ar" ? "مختارات الخليج" : "Gulf edit"}</LocalLink>
    : null;
  const merchantHref = merchantPortalHref(locale);
  const merchantLabel = locale === "ar" ? "بوابة التاجر" : "Merchant portal";
  const router = useRouter();
  const client = useApolloClient();
  const { customer, ready } = useCustomer();
  const menu = useRef<HTMLDialogElement>(null);
  const [logout, { loading: loggingOut }] = useMutation(LOGOUT_USER);
  const { data, refetch } = useQuery(GET_CART, {
    variables: { userId: customer?.id || "000000000000000000000000" },
    skip: !customer?.id,
    fetchPolicy: "cache-and-network",
  });
  useEffect(() => {
    const sync = () => { if (customer?.id) refetch().catch(() => {}); };
    window.addEventListener(CART_CHANGED, sync);
    return () => window.removeEventListener(CART_CHANGED, sync);
  }, [customer?.id, refetch]);
  const count = customer ? cartQuantity(data?.getCart?.products ?? []) : 0;
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);

  function changeLanguage(next: string) {
    if (!isLocale(next) || next === locale) return;
    const path = router.asPath.replace(/^\/[^/?#]+/, `/${next}`);
    void router.push(path.startsWith(`/${next}`) ? path : `/${next}`);
  }

  const signOut = async () => {
    try {
      await logout();
      try { localStorage.removeItem("customerDetail"); } catch { /* Browser storage is optional. */ }
      try { sessionStorage.removeItem("highstyle:delivery"); } catch { /* Browser storage is optional. */ }
      await client.clearStore();
      window.dispatchEvent(new Event(CUSTOMER_CHANGED));
      router.push(`/${locale}`);
    } catch (_) { router.push(`/${locale}/page/account/login`); }
  };
  const navigation = <>
    <LocalLink href="/shop">{text("shop")}</LocalLink>
    <LocalLink href="/shop?sale=1" className="hs-offers">{text("offers")}</LocalLink>
    {gulfLink}
    <LocalLink href="/page/account/orders">{text("orders")}</LocalLink>
    {merchantHref && <a className="hs-merchant-desktop" href={merchantHref}>{merchantLabel}</a>}
  </>;
  return <>
    <a className="hs-skip" href="#main-content">{text("skip")}</a>
    <div className="hs-announcement">{process.env.NEXT_PUBLIC_PAYMENT_MODE === "test" ? text("testStore") : text("tagline")}</div>
    <header className="hs-header">
      <div className="hs-container hs-header-main">
        <button type="button" className="hs-menu-open hs-icon-button" aria-label={text("menu")}
          aria-haspopup="dialog" onClick={() => menu.current?.showModal()}><Icon name="menu" /></button>
        <HighStyleMark label="HighStyle home" />
        <nav className="hs-desktop-nav" aria-label={text("shop")}>{navigation}</nav>
        <InstantSearch />
        <div className="hs-header-actions">
          <label className="hs-visually-hidden" htmlFor="store-language">{text("language")}</label>
          <select id="store-language" className="hs-language" value={locale} onChange={event => changeLanguage(event.target.value)}>
            {supportedLocales.map(key => <option key={key} value={key}>{key === "ar" ? "عربي" : key.toUpperCase()}</option>)}
          </select>
          <LocalLink className="hs-icon-button hs-account-link" href={customer ? "/page/account/profile" : "/page/account/login"} aria-label={customer ? text("account") : text("signIn")}><Icon name="user" /></LocalLink>
          <LocalLink className="hs-icon-button hs-wishlist-link" href="/page/account/wishlist" aria-label={text("wishlist")}><Icon name="heart" /></LocalLink>
          <LocalLink className="hs-icon-button hs-bag-link" href="/page/account/cart" aria-label={`${text("bag")}${count ? ` (${count})` : ""}`}><Icon name="bag" />{count > 0 && <span className="hs-count">{count > 99 ? "99+" : count}</span>}</LocalLink>
        </div>
      </div>
      <dialog className="hs-menu" ref={menu} aria-label={text("menu")}>
        <button className="hs-icon-button" type="button" aria-label={text("close")} onClick={() => menu.current?.close()}><Icon name="close" /></button>
        <nav aria-label={text("shop")} onClick={() => menu.current?.close()}>
          {navigation}
          <LocalLink href="/page/account/wishlist">{text("wishlist")}</LocalLink>
        </nav>
      </dialog>
      {(!ready || customer) && <div className="hs-container hs-account-row">
        {customer && <><bdi>{customer.firstname}</bdi><button type="button" onClick={signOut} disabled={loggingOut}>{text("signOut")}</button></>}
      </div>}
    </header>
  </>;
}
