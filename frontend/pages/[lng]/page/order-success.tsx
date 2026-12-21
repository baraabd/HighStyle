import { useEffect, useState } from "react";
import { useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import CommonLayout from "../../../components/shop/common-layout";
import { GET_MY_ORDERS } from "../../../GraphQL/Queries/orderQueries";
import LocalLink from "../../../components/LocalLink";
import { accountPath } from "../../../components/account/presentation";
import Icon from "../../../components/storefront/Icon";
import GulfJourney from "../../../components/gulf/GulfJourney";
import GuestUpgrade from "../../../components/checkout/GuestUpgrade";
import OrderChanges from "../../../components/checkout/OrderChanges";
import { postPurchaseText } from "../../../components/checkout/postPurchaseText";
import OrderSummary from "../../../components/storefront/OrderSummary";
import useStoreText from "../../../components/storefront/useStoreText";
import useCustomer, { refreshCart } from "../../../components/storefront/useCustomer";
import { clearCheckoutRecovery, hasReservedCheckout, validId } from "../../../components/storefront/checkoutRecovery";

export default function OrderSuccess() {
  const { text, locale } = useStoreText();
  const copy = postPurchaseText(locale);
  const router = useRouter();
  const { customer, ready } = useCustomer();
  const [timedOut, setTimedOut] = useState(false);
  const id = validId(router.query.order_id) ? router.query.order_id : null;
  const { data, loading, error, refetch, startPolling, stopPolling } = useQuery(GET_MY_ORDERS, { variables: { customerId: customer?.id ?? "", orderId: id, details: true }, skip: !customer?.id || !id, fetchPolicy: "network-only", notifyOnNetworkStatusChange: true });
  const order = data?.GetMyOrder?.find(item => item.id === id);
  const paid = order?.paymentStatus === "PAID";
  const failed = order?.paymentStatus === "FAILED" || order?.orderStatus === "CANCELED";
  const refunded = ["REFUNDED", "PARTIALLY_REFUNDED"].includes(order?.paymentStatus ?? "");
  const canceling = !!order?.cancellationRequestedAt && !refunded;
  const pending = (order?.paymentStatus === "PENDING" && !failed) || canceling;
  useEffect(() => {
    setTimedOut(false);
    if (!id) return;
    const timeout = setTimeout(() => setTimedOut(true), 90_000);
    return () => clearTimeout(timeout);
  }, [id, canceling]);
  useEffect(() => {
    if (!pending || timedOut || error) return;
    const sync = () => {
      if (document.visibilityState === "hidden") stopPolling();
      else startPolling(2500);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      stopPolling();
    };
  }, [pending, timedOut, error, startPolling, stopPolling]);
  useEffect(() => {
    if (paid) { refreshCart(); try { sessionStorage.removeItem("highstyle:delivery"); } catch (_) {} }
  }, [paid]);
  useEffect(() => {
    if (customer?.id && order && !hasReservedCheckout(order)) {
      try { clearCheckoutRecovery(window.sessionStorage, customer.id, order.id); } catch (_) {}
    }
  }, [customer?.id, order]);
  const title = canceling ? copy.refundPending : text(paid ? "paid" : refunded ? "refunded" : failed ? "failed" : "confirming");
  const message = canceling ? copy.refundNote : text(paid ? "paidBody" : refunded ? "refundedBody" : failed ? "failedBody" : timedOut ? "pendingLong" : "confirmingBody");
  const track = order?.isCjSandbox && !customer?.isGuest && (paid || refunded);
  const backToBag = failed && !refunded && !canceling;
  const retry = () => void refetch().catch(() => undefined);
  return <CommonLayout title={text("confirmation")}><section className="hs-container hs-page-space hs-confirmation">
    {!ready || (loading && !data) ? <div className="hs-empty" role="status"><span className="hs-spinner" />{text("confirming")}</div> : !customer ? <div className="hs-empty"><Icon name="user" size={40} /><h1>{text("signIn")}</h1><LocalLink className="hs-button" href={`/page/account/login?returnTo=${encodeURIComponent(`/${locale}/page/order-success${id ? `?order_id=${id}` : ""}`)}`}>{text("signIn")}</LocalLink></div> : error ? <div className="hs-empty" role="alert"><Icon name="info" size={40} /><p>{text("confirmationError")}</p><button type="button" className="hs-button" onClick={retry}>{text("checkStatus")}</button><LocalLink href="/page/account/orders" className="hs-text-button">{text("orders")}</LocalLink></div> : !id || !order ? <div className="hs-empty"><Icon name="bag" size={40} /><h1>{text(id ? "orderNotFound" : "unknownOrder")}</h1><LocalLink className="hs-button" href="/page/account/orders">{text("orders")}</LocalLink></div> : <>
      <div className={`hs-confirmation-banner ${paid && !canceling ? "hs-confirmation-success" : ""}`}
        aria-live="polite" data-testid="order-message">
        <div className="hs-confirmation-symbol">
          {pending && !timedOut ? <span className="hs-spinner" /> : <Icon name={paid && !canceling ? "check" : "info"} size={30} />}
        </div>
        <h1>{title}</h1>
        <p>{message}</p>
        {validId(order.parentOrder) && <LocalLink className="hs-text-button"
          href={`/page/order-success?order_id=${order.parentOrder}`}>{copy.original}</LocalLink>}
      </div>
      {paid && !canceling && <OrderChanges key={order.id} order={order} customerId={customer.id} reload={refetch} />}
      <OrderSummary order={order} />
      {customer.isGuest && paid && !canceling && <GuestUpgrade key={order.id} orderId={order.id} locale={locale} />}
      {order.isGulf && (paid || refunded) && <GulfJourney key={order.id} orderId={order.id} locale={locale} />}
      <div className="hs-confirmation-actions">
        <LocalLink className="hs-button" href={track ? accountPath("tracking", order.id) : backToBag ? "/page/account/cart" : "/page/account/orders"}>
          {track ? (locale === "ar" ? "متابعة الشحنة التجريبية" : "Track test shipment") : text(backToBag ? "viewBag" : "orders")}
          <Icon name="arrow" size={18} />
        </LocalLink>
        {pending ? <button type="button" className="hs-button hs-button-outline" onClick={retry} disabled={loading}>{text("checkStatus")}</button> :
          <LocalLink className="hs-button hs-button-outline" href="/#collection">{text("resume")}</LocalLink>}
      </div>
    </>}
  </section></CommonLayout>;
}
