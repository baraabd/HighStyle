import { useEffect, useState } from "react";
import { useQuery } from "@apollo/client/react";
import { useRouter } from "next/router";
import CommonLayout from "../../../components/shop/common-layout";
import { GET_MY_ORDERS } from "../../../GraphQL/Queries/orderQueries";
import LocalLink from "../../../components/LocalLink";
import Icon from "../../../components/storefront/Icon";
import GulfJourney from "../../../components/gulf/GulfJourney";
import OrderSummary from "../../../components/storefront/OrderSummary";
import useStoreText from "../../../components/storefront/useStoreText";
import useCustomer, { refreshCart } from "../../../components/storefront/useCustomer";
import { useExperience } from "../../../components/storefront/Experience";
import { copyFor } from "../../../components/gulf/presentation";
import useCheckoutContext from "../../../components/storefront/useCheckoutContext";
import { readEstimate, readSellerDays, sellerMessage } from "../../../components/storefront/checkoutContext";
import styles from "../../../components/storefront/checkout.module.css";
import { readCheckoutRecovery, clearCheckoutRecovery, hasReservedCheckout, validId } from "../../../components/storefront/checkoutRecovery";

export default function OrderSuccess() {
  const { text, locale } = useStoreText();
  const router = useRouter();
  const t = copyFor(locale);
  const { enabled, track } = useExperience();
  const { customer, ready } = useCustomer();
  const [timedOut, setTimedOut] = useState(false);
  const id = validId(router.query.order_id) ? router.query.order_id : null;
  const { data, loading, error, refetch, startPolling, stopPolling } = useQuery(GET_MY_ORDERS, { variables: { customerId: customer?.id ?? "", orderId: id, details: true }, skip: !customer?.id || !id, fetchPolicy: "network-only", notifyOnNetworkStatusChange: true });
  const order = data?.GetMyOrder?.find(item => item.id === id);
  const paid = order?.paymentStatus === "PAID";
  const failed = order?.paymentStatus === "FAILED" || order?.orderStatus === "CANCELED";
  const refunded = ["REFUNDED", "PARTIALLY_REFUNDED"].includes(order?.paymentStatus ?? "");
  const pending = order?.paymentStatus === "PENDING" && !failed;
  const delivery = useCheckoutContext(customer?.id ?? "", enabled && customer && order && paid && !failed
    ? "window/" + order.id : null);
  const estimate = readEstimate(delivery.data);
  const days = readSellerDays(delivery.data);
  useEffect(() => {
    setTimedOut(false);
    if (!id) return;
    const timeout = setTimeout(() => setTimedOut(true), 90_000);
    return () => clearTimeout(timeout);
  }, [id]);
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
      try {
        const storage = window.sessionStorage;
        const returning = readCheckoutRecovery(storage, customer.id) === order.id;
        clearCheckoutRecovery(storage, customer.id, order.id);
        if (returning && (paid || failed)) track(paid ? "checkout_complete" : "checkout_error");
      } catch { /* The verified order remains visible without storage. */ }
    }
  }, [customer?.id, order, paid, failed, track]);
  const title = paid ? "paid" : refunded ? "refunded" : failed ? "failed" : "confirming";
  const message = paid ? "paidBody" : refunded ? "refundedBody" : failed ? "failedBody" : timedOut ? "pendingLong" : "confirmingBody";
  return <CommonLayout title={text("confirmation")}><section className="hs-container hs-page-space hs-confirmation">
    {!ready || (loading && !data) ? <div className="hs-empty" role="status"><span className="hs-spinner" />{text("confirming")}</div> : !customer ? <div className="hs-empty"><Icon name="user" size={40} /><h1>{text("signIn")}</h1><LocalLink className="hs-button" href={`/page/account/login?returnTo=${encodeURIComponent(`/${locale}/page/order-success${id ? `?order_id=${id}` : ""}`)}`}>{text("signIn")}</LocalLink></div> : error ? <div className="hs-empty" role="alert"><Icon name="info" size={40} /><p>{text("confirmationError")}</p><button type="button" className="hs-button" onClick={() => refetch()}>{text("checkStatus")}</button><LocalLink href="/page/account/orders" className="hs-text-button">{text("orders")}</LocalLink></div> : !id || !order ? <div className="hs-empty"><Icon name="bag" size={40} /><h1>{text(id ? "orderNotFound" : "unknownOrder")}</h1><LocalLink className="hs-button" href="/page/account/orders">{text("orders")}</LocalLink></div> : <>
      <div className={`hs-confirmation-banner ${paid ? "hs-confirmation-success" : ""}`} aria-live="polite" data-testid="order-message"><div className="hs-confirmation-symbol">{pending && !timedOut ? <span className="hs-spinner" /> : <Icon name={paid ? "check" : "info"} size={30} />}</div><h1>{text(title)}</h1><p>{text(message)}</p></div>
      {enabled && paid && !failed && <div className={styles.delivery}>
        <div aria-live="polite">
          {estimate ? <>
            <strong>{t("Estimated delivery at checkout", "مدة التوصيل المقدّرة عند الشراء")}</strong>
            <p><bdi>{estimate.carrier} · {estimate.deliveryDaysMin}–{estimate.deliveryDaysMax}</bdi> {t("business days", "أيام عمل")}</p>
          </> : <strong>{days ? sellerMessage(days, locale) : text("orderStatus")}</strong>}
        </div>
        {order.isGulf
          ? <a href="#delivery" className="hs-text-button">{t("View tracking", "عرض التتبّع")}</a>
          : <a href="#details" className="hs-text-button">{t("View order status", "عرض حالة الطلب")}</a>}
      </div>}
      <div id="details" tabIndex={-1} className={styles.anchor}><OrderSummary order={order} /></div>
      {order.isGulf && (paid || refunded) && <div id="delivery" tabIndex={-1} className={styles.anchor}>
        <GulfJourney key={order.id} orderId={order.id} locale={locale} />
      </div>}
      <div className="hs-confirmation-actions"><LocalLink className="hs-button" href={failed ? "/page/account/cart" : "/page/account/orders"}>{text(failed ? "viewBag" : "orders")}<Icon name="arrow" size={18} /></LocalLink>{pending ? <button type="button" className="hs-button hs-button-outline" onClick={() => refetch()} disabled={loading}>{text("checkStatus")}</button> : <LocalLink className="hs-button hs-button-outline" href="/#collection">{text("resume")}</LocalLink>}</div>
    </>}
  </section></CommonLayout>;
}
