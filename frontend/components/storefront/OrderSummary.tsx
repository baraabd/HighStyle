import type { Order } from "../../GraphQL/Queries/orderQueries";
import { DispatchOrigin } from "../dispatch/Dispatch";
import { currencyScale, formatMoney } from "./commerce";
import useStoreText from "./useStoreText";

const labels: Readonly<Record<string, string>> = { PENDING: "pending", PAID: "paidLabel", FAILED: "failedLabel", REFUNDED: "refundedLabel", PARTIALLY_REFUNDED: "partialRefund", SHIPPED: "shipped", DELIVERED: "delivered", COMPLETED: "completed", CANCELED: "canceledLabel" };

export function statusText(status: string, text: (key: string) => string) {
  return labels[status] ? text(labels[status]) : status;
}

export function orderDate(value: string | number, locale: string) {
  const milliseconds = /^\d+$/.test(String(value)) ? Number(value) : value;
  const date = new Date(milliseconds);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date) : "—";
}

export default function OrderSummary({ order }: { order: Order }) {
  const { text, locale } = useStoreText();
  const currency = order.currency?.toUpperCase() || "USD";
  const scale = currencyScale(currency);
  const wallet = (order.walletMinor ?? 0) / scale;
  return <div className="hs-card" data-testid="order-summary">
    {order.isCjSandbox && <p role="status">{locale === "ar" ?
      "طلب تجريبي · الدفع والشحن والإرجاع محاكاة فقط." : "Test order · Payment, shipping and returns are simulated."}</p>}
    <dl className="hs-order-metadata"><div><dt>{text("orderReference")}</dt><dd>{order.id}</dd></div><div><dt>{text("date")}</dt><dd>{orderDate(order.createdAt, locale)}</dd></div><div><dt>{text("paymentStatus")}</dt><dd data-testid="order-status" data-payment-status={order.paymentStatus}>{statusText(order.paymentStatus, text)}</dd></div><div><dt>{text("orderStatus")}</dt><dd>{statusText(order.orderStatus, text)}</dd></div></dl>
    <div className="hs-order-lines">
      {order.products?.map((item, index) => <div className="hs-order-line" key={item.productId + "-" + index}>
        <span>
          {item.quantity} × <bdi>{item.title || item.productId}</bdi>
          {(item.size || item.color) && <small> · <bdi>{[item.size, item.color].filter(Boolean).join(" / ")}</bdi></small>}
          <DispatchOrigin code={item.cjCountryCode} />
        </span>
        {item.totalAmountMinor != null && <strong>{formatMoney(item.totalAmountMinor / scale, locale, currency)}</strong>}
      </div>)}
      <div className="hs-order-line"><strong>{text("total")}</strong><strong>{formatMoney(order.finalTotal, locale, currency)}</strong></div>
      {wallet > 0 && <>
        <div className="hs-order-line"><span>{locale === "ar" ? "المحفظة" : locale === "sv" ? "Plånbok" : "Wallet"}</span><bdi>{formatMoney(wallet, locale, currency)}</bdi></div>
        <div className="hs-order-line"><span>{locale === "ar" ? "البطاقة" : locale === "sv" ? "Kort" : "Card"}</span><bdi>{formatMoney(order.finalTotal - wallet, locale, currency)}</bdi></div>
      </>}
    </div>
    {order.shippingAddress && <section className="hs-order-address"><h2>{text("address")}</h2><p>{[order.shippingAddress.street, order.shippingAddress.unit].filter(Boolean).join(" · ")}<br />{[order.shippingAddress.postalCode, order.shippingAddress.city].filter(Boolean).join(" ")}<br />{[order.shippingAddress.state, order.shippingAddress.country].filter(Boolean).join(", ")}</p></section>}
  </div>;
}
