import dynamic from "next/dynamic";
import { useRouter } from "next/router";
import { useQuery } from "@apollo/client/react";
import { GET_MY_ORDERS, type Order } from "../../GraphQL/Queries/orderQueries";
import LocalLink from "../LocalLink";
import CommonLayout from "../shop/common-layout";
import { formatMoney } from "../storefront/commerce";
import Icon from "../storefront/Icon";
import { orderDate, statusText } from "../storefront/OrderSummary";
import useCustomer from "../storefront/useCustomer";
import { accountPath, orderOption, sectionOf, sectionsFor, type Section } from "./presentation";
import { Loading, Retry, useAccountText } from "./shared";
import TrackingPanel from "./TrackingPanel";
import ExchangePanel from "./ExchangePanel";
import Subscriptions from "./Subscriptions";
import WalletPanel from "./WalletPanel";
import PurchaseActions from "./PurchaseActions";
import { postPurchaseText } from "../checkout/postPurchaseText";
import { remainingSeconds } from "../checkout/orderWindow";

const ReturnPanel = dynamic(() => import("../dispatch/ReturnPanel"), { loading: Loading });

function OrderPicker({ orders, active, section, refresh }: {
  orders: Order[]; active: Order; section: Section; refresh: () => Promise<unknown>;
}) {
  const { text, locale, t } = useAccountText();
  const router = useRouter();
  const route = (order: Order) => accountPath(sectionOf(section, order.isCjSandbox), order.id);
  return <aside className="ac-picker">
    <div className="ac-row">
      <h2>{text("orders")}</h2>
      <button className="ac-icon" aria-label={text("refresh")} onClick={() => void refresh().catch(() => undefined)}><Icon name="refresh" size={18} /></button>
    </div>
    <select aria-label={t("اختر طلبًا", "Choose order")} value={active.id} onChange={event => {
      const next = orders.find(item => item.id === event.target.value);
      if (next) void router.push("/" + locale + route(next), undefined, { shallow: true, scroll: false });
    }}>
      {orders.map(order => <option key={order.id} value={order.id}>
        {order.isCjSandbox && (t("تجريبي", "Test") + " · ")}{orderOption(order.id, orderDate(order.createdAt, locale), statusText(order.orderStatus, text))}
      </option>)}
    </select>
    <nav aria-label={text("orders")}>
      {orders.map(order => <LocalLink key={order.id} href={route(order)} shallow scroll={false}
        aria-current={active.id === order.id ? "true" : undefined}>
        <span className="ac-row"><bdi>#{order.id.slice(-8)}</bdi><small>{orderDate(order.createdAt, locale)}</small></span>
        <span className="ac-row">
          <strong><bdi>{formatMoney(order.finalTotal, locale, order.currency?.toUpperCase() || "USD")}</bdi></strong>
          <span>{order.isCjSandbox && (t("تجريبي", "Test") + " · ")}{statusText(order.orderStatus, text)}</span>
        </span>
      </LocalLink>)}
    </nav>
  </aside>;
}

function OrderCenter({ customerId, guest }: { customerId: string; guest: boolean }) {
  const { t, text, locale } = useAccountText();
  const copy = postPurchaseText(locale);
  const { query } = useRouter();
  const { data, error, refetch } = useQuery(GET_MY_ORDERS, {
    variables: { customerId }, fetchPolicy: "no-cache", notifyOnNetworkStatusChange: false,
  });
  const orders = data?.GetMyOrder ?? [];
  const selected = orders.find(item => item.id === query.order) ?? orders[0];
  const sandbox = Boolean(selected?.isCjSandbox);
  const section = guest ? "tracking" : sectionOf(query.section, sandbox);
  const titles = {
    returns: t("الإرجاع", "Returns"),
    tracking: t("تتبّع الشحنة", "Tracking"),
    exchange: t("الاستبدال", "Exchange"),
    subscriptions: t("الطلبات المتكرّرة", "Buy again"),
    wallet: t("محفظة المشتريات", "Documents"),
  };
  if (error) return <Retry retry={refetch} />;
  if (!data) return <Loading />;
  if (!selected) return <div className="hs-empty">
    <Icon name="bag" size={42} /><h2>{text("noOrders")}</h2>
    <LocalLink className="ac-primary" href="/#collection">{text("explore")}</LocalLink>
  </div>;
  const orderId = selected.id;
  const canceling = selected.paymentStatus === "PAID" && !!selected.cancellationRequestedAt;
  const showActions = guest || (section === "tracking" && (canceling || remainingSeconds(selected, Date.now()) > 0));
  return <div className="ac-layout">
    <OrderPicker orders={orders} active={selected} section={section} refresh={refetch} />
    <article className="ac-main">
      <header className="ac-row ac-summary">
        <div><span className="ac-kicker">{text("orderReference")} · {canceling ? copy.refundPending : statusText(selected.paymentStatus, text)}</span>
          <bdi>{orderId}</bdi>
          {selected.parentOrder && <div><LocalLink className="ac-link" href={"/page/order-success?order_id=" + selected.parentOrder}>
            {copy.original}
          </LocalLink></div>}
        </div>
        <LocalLink className="ac-link" href={"/page/order-success?order_id=" + orderId}>
          {text("viewOrder")}<Icon name="arrow" size={16} />
        </LocalLink>
      </header>
      {!guest && <nav className="ac-sections" data-sandbox={sandbox} aria-label={t("خدمات الطلب", "Order services")}>
        {sectionsFor(sandbox).map(name => <LocalLink key={name} href={accountPath(name, orderId)} shallow scroll={false}
          aria-current={name === section ? "page" : undefined}>{titles[name]}</LocalLink>)}
      </nav>}
      <div className="ac-panel" key={orderId}>
        {showActions && <PurchaseActions key={[selected.paymentStatus, selected.orderStatus, canceling].join("-")}
          customerId={customerId} orderId={orderId} guest={guest} refresh={refetch} />}
        {!guest && <>
          {section === "tracking" && !canceling && <TrackingPanel orderId={orderId} sandbox={sandbox} />}
          {section === "returns" && <ReturnPanel orderId={orderId} customerId={customerId} refresh={refetch} />}
          {section === "exchange" && <ExchangePanel orderId={orderId} customerId={customerId} refresh={refetch} />}
          {section === "subscriptions" && <Subscriptions orderId={orderId} />}
          {section === "wallet" && <WalletPanel orderId={orderId} walletMinor={selected.walletMinor ?? 0} />}
        </>}
      </div>
    </article>
  </div>;
}

export default function AccountCenter({ profile = false }: { profile?: boolean }) {
  const { t, text, locale } = useAccountText();
  const { ready, customer } = useCustomer();
  const router = useRouter();
  const guest = Boolean(customer?.isGuest);
  const returnTo = router.isReady ? router.asPath : "/" + locale + "/page/account/orders";
  return <CommonLayout title={profile ? text("account") : text("orders")}>
    <section className="hs-container ac-center">
      <header className="ac-head">
        <div>
          <span className="ac-kicker" dir="ltr">HIGHSTYLE &nbsp; / &nbsp; MAISON</span>
          <h1>{guest ? text("orders") : profile ? text("account") : t("مركز الطلبات", "Order centre")}</h1>
          {customer && !guest && <p><bdi>{customer.firstname} {customer.lastname}</bdi>{profile && <> · <bdi>{customer.email}</bdi></>}</p>}
        </div>
        {customer && !guest && <nav aria-label={text("account")}>
          <LocalLink className="ac-link" href={profile ? "/page/account/forget-pwd" : "/page/account/profile"}>
            {profile ? text("forgot") : text("account")}
          </LocalLink>
          <LocalLink className="ac-link" href="/page/account/wishlist">{text("wishlist")}</LocalLink>
        </nav>}
      </header>
      {!ready ? <Loading /> : !customer ? <div className="hs-empty"><Icon name="user" size={36} />
        <LocalLink className="ac-primary" href={"/page/account/login?returnTo=" + encodeURIComponent(returnTo)}>
          {text("signIn")}
        </LocalLink>
      </div> : <OrderCenter key={customer.id} customerId={customer.id} guest={guest} />}
    </section>
  </CommonLayout>;
}
