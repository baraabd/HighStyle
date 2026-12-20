import { useEffect, useState } from "react";
import { useQuery } from "@apollo/client/react";
import CommonLayout from "../../../../components/shop/common-layout";
import { GET_MY_ORDERS } from "../../../../GraphQL/Queries/orderQueries";
import LocalLink from "../../../../components/LocalLink";
import Icon from "../../../../components/storefront/Icon";
import { orderDate, statusText } from "../../../../components/storefront/OrderSummary";
import { formatMoney } from "../../../../components/storefront/commerce";
import { remainingSeconds } from "../../../../components/checkout/orderWindow";
import { postPurchaseText } from "../../../../components/checkout/postPurchaseText";
import useCustomer from "../../../../components/storefront/useCustomer";
import useStoreText from "../../../../components/storefront/useStoreText";

export default function OrdersPage() {
  const { text, locale } = useStoreText();
  const copy = postPurchaseText(locale);
  const { customer, ready } = useCustomer();
  const { data, loading, error, refetch } = useQuery(GET_MY_ORDERS, {
    variables: { customerId: customer?.id ?? "" },
    skip: !customer?.id,
    fetchPolicy: "network-only",
    notifyOnNetworkStatusChange: true,
  });
  const orders = data?.GetMyOrder ?? [];
  const [now, setNow] = useState(Date.now);
  const nextChange = Math.min(...orders.map(order => remainingSeconds(order, now)).filter(seconds => seconds > 0));
  useEffect(() => {
    if (!Number.isFinite(nextChange)) return;
    const timeout = setTimeout(() => setNow(Date.now()), Math.max(0, now + nextChange * 1000 - Date.now()));
    return () => clearTimeout(timeout);
  }, [now, nextChange]);
  const retry = () => void refetch().catch(() => undefined);

  return <CommonLayout title={text("orders")}>
    <section className="hs-container hs-page-space">
      <div className="hs-section-title">
        <div className="hs-page-heading">
          <span className="hs-eyebrow">HIGHSTYLE / {text("account")}</span>
          <h1>{text("orders")}</h1>
        </div>
        {customer && <button type="button" className="hs-icon-button hs-button-outline"
          disabled={loading} onClick={retry} aria-label={text("refresh")}><Icon name="refresh" /></button>}
      </div>
      {!ready || (loading && !data && customer) ? <div className="hs-empty" role="status">
        <span className="hs-spinner" />
      </div> : !customer ? <div className="hs-empty">
        <Icon name="user" size={42} />
        <LocalLink href={`/page/account/login?returnTo=${encodeURIComponent(`/${locale}/page/account/orders`)}`}
          className="hs-button">{text("signIn")}</LocalLink>
      </div> : error ? <div className="hs-empty" role="alert">
        <p>{text("confirmationError")}</p>
        <button type="button" className="hs-button" onClick={retry}>{text("retry")}</button>
      </div> : !orders.length ? <div className="hs-empty">
        <Icon name="bag" size={42} />
        <h2>{text("noOrders")}</h2>
        <LocalLink className="hs-button" href="/#collection">{text("explore")}</LocalLink>
      </div> : <div className="hs-orders-list">
        {orders.map(order => <article className="hs-card" key={order.id}>
          <div>
            <span className="hs-small">{orderDate(order.createdAt, locale)}</span>
            <h2>{text("orderReference")} <bdi>{order.id}</bdi></h2>
            <p>{order.cancellationRequestedAt && order.paymentStatus === "PAID" ? copy.refundPending :
              <>{statusText(order.paymentStatus, text)} · {statusText(order.orderStatus, text)}</>}</p>
            {order.parentOrder && <span className="hs-small">{copy.extra}</span>}
          </div>
          <strong className="hs-order-amount"><bdi>{formatMoney(order.finalTotal, locale, order.currency?.toUpperCase() || "USD")}</bdi></strong>
          <LocalLink href={`/page/order-success?order_id=${order.id}`} className="hs-button hs-button-outline">
            {remainingSeconds(order, now) > 0 ? copy.viewEdit : text("viewOrder")}<Icon name="arrow" size={18} />
          </LocalLink>
        </article>)}
      </div>}
    </section>
  </CommonLayout>;
}
