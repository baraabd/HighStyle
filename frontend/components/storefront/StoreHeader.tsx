import { useEffect, useState } from "react";
import { useApolloClient, useMutation, useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import LocalLink from "../LocalLink";
import { isLocale, merchantPortalHref, supportedLocales } from "./commerce";
import { GET_CART, cartQuantity } from "../../GraphQL/Queries/cartQueries";
import { LOGOUT_USER } from "../../GraphQL/Mutations/authMutations";
import useCustomer, { CART_CHANGED, CUSTOMER_CHANGED } from "./useCustomer";
import useStoreText from "./useStoreText";
import Icon from "./Icon";
import { useExperience } from "./Experience";
import DisplaySettings from "./DisplaySettings";
import HighStyleMark from "./HighStyleMark";

export default function StoreHeader() {
  const { text, locale } = useStoreText();
  const { enabled, track } = useExperience();
  const gulfLink = process.env.NEXT_PUBLIC_GULF_ENABLED === "true"
    ? <LocalLink href="/gulf">{locale === "ar" ? "مختارات الخليج" : "Gulf edit"}</LocalLink>
    : null;
  const merchantHref = merchantPortalHref(locale);
  const merchantLabel = locale === "ar" ? "بوابة التاجر" : "Merchant portal";
  const router = useRouter();
  const client = useApolloClient();
  const { customer, ready } = useCustomer();
  const [search, setSearch] = useState("");
  const [logout, { loading: loggingOut }] = useMutation(LOGOUT_USER);
  const { data, refetch } = useQuery(GET_CART, {
    variables: { userId: customer?.id || "000000000000000000000000" },
    skip: !customer?.id,
    fetchPolicy: "cache-and-network",
  });
  useEffect(() => { setSearch(typeof router.query.q === "string" ? router.query.q : ""); }, [router.query.q]);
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

  useEffect(() => {
    if (!enabled) return;
    function focusSearch(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== "k" ||
          event.defaultPrevented || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      const field = document.querySelector<HTMLInputElement>("#store-search");
      field?.focus();
      field?.select();
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [enabled]);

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
  return <>
    <a className="hs-skip" href="#main-content">{text("skip")}</a>
    <div className="hs-announcement">{process.env.NEXT_PUBLIC_PAYMENT_MODE === "test" ? text("testStore") : text("tagline")}</div>
    <header className="hs-header">
      <div className="hs-container hs-header-main">
        <HighStyleMark label="HighStyle home" />
        <nav className="hs-desktop-nav" aria-label={text("shop")}>
          <LocalLink href="/#collection">{text("shop")}</LocalLink>
          {gulfLink}
          <LocalLink href="/page/account/orders">{text("orders")}</LocalLink>
          {merchantHref && <a className="hs-merchant-desktop" href={merchantHref}>{merchantLabel}</a>}
        </nav>
        <form className="hs-search" role="search" onSubmit={event => {
          event.preventDefault();
          track("catalog_search");
          router.push({ pathname: `/${locale}`, query: search.trim() ? { q: search.trim() } : {}, hash: "collection" });
        }}>
          <label className="hs-visually-hidden" htmlFor="store-search">{text("search")}</label>
          <input id="store-search" aria-keyshortcuts={enabled ? "Control+k Meta+k" : undefined} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={text("searchPlaceholder")} maxLength={100} />
          {enabled && <kbd aria-hidden="true">⌘ / Ctrl K</kbd>}
          <button type="submit" aria-label={text("search")}><Icon name="search" size={20} /></button>
        </form>
        <div className="hs-header-actions">
          {enabled && typeof HTMLDialogElement !== "undefined" && typeof HTMLDialogElement.prototype.showModal === "function" && <DisplaySettings />}
          <label className="hs-visually-hidden" htmlFor="store-language">{text("language")}</label>
          <select id="store-language" className="hs-language" value={locale} onChange={event => changeLanguage(event.target.value)}>
            {supportedLocales.map(key => <option key={key} value={key}>{key === "ar" ? "عربي" : key.toUpperCase()}</option>)}
          </select>
          <LocalLink className="hs-icon-button hs-account-link" href={customer ? "/page/account/profile" : "/page/account/login"} aria-label={customer ? text("account") : text("signIn")}><Icon name="user" /></LocalLink>
          <LocalLink className="hs-icon-button hs-bag-link" href="/page/account/cart" aria-label={`${text("bag")}${count ? ` (${count})` : ""}`}><Icon name="bag" />{count > 0 && <span className="hs-count">{count > 99 ? "99+" : count}</span>}</LocalLink>
        </div>
      </div>
      {!enabled && (merchantHref || gulfLink) && <div className="hs-container hs-merchant-mobile">{gulfLink}{merchantHref && <a href={merchantHref}>{merchantLabel}</a>}</div>}
      {(!ready || customer) && <div className="hs-container hs-account-row">
        {customer && <><bdi>{customer.firstname}</bdi><button type="button" onClick={signOut} disabled={loggingOut}>{text("signOut")}</button></>}
      </div>}
    </header>
  </>;
}
