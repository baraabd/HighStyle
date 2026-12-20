import { useState } from "react";
import { useMutation, useQuery } from "@apollo/client/react";
import LocalLink from "../LocalLink";
import { GET_MY_ORDERS, type OrderItem } from "../../GraphQL/Queries/orderQueries";
import { EXCHANGES, REQUEST_EXCHANGE, type ExchangeOption } from "./documents";
import { accountPath, changedVariant, localTime } from "./presentation";
import { Empty, ItemTitle, Loading, Retry, useAccountText, useAction } from "./shared";

const reasons: Record<string, [string, string]> = {
  DELIVERY: ["يتاح الاستبدال بعد تأكيد التسليم.", "Exchange opens after confirmed delivery."],
  EXPIRED: ["انتهت مهلة الاستبدال.", "The exchange window has closed."],
  STOCK: ["لا يوجد بديل متوفر حاليًا.", "No replacement is in stock."],
  SUPPLIER: ["يخضع هذا الطلب لسياسة إرجاع المورّد.", "This order follows the supplier’s return policy."],
  NO_VARIANT: ["لا تتوفر خيارات بديلة.", "No alternative variants are available."],
  PAYMENT: ["حالة الدفع لا تسمح بالاستبدال.", "This payment is not eligible for exchange."],
  REPLACEMENT: ["هذا طلب بديل.", "This is a replacement order."],
};

function ExchangeLine({ option, item, orderId, reload }: {
  option: ExchangeOption; item: OrderItem; orderId: string; reload: () => Promise<unknown>;
}) {
  const { t, text, locale } = useAccountText();
  const [size, setSize] = useState(option.sizes.length ? item.size || "" : "");
  const [color, setColor] = useState(option.colors.length ? item.color || "" : "");
  const [request] = useMutation(REQUEST_EXCHANGE, { fetchPolicy: "no-cache" });
  const { run, pending, feedback } = useAction();
  const { sizes, colors, lineIndex, deadline, reason, replacementOrderId } = option;
  const valid = (!sizes.length || sizes.includes(size)) && (!colors.length || colors.includes(color)) &&
    changedVariant(item, size, color);
  const conditions = [
    ["unused", t("القطعة غير مستخدمة", "The item is unused")],
    ["tags", t("البطاقات ما زالت مثبّتة", "Tags are attached")],
    ["packaging", t("العبوة الأصلية متوفرة", "I have the original packaging")],
  ];
  return <section className="ac-item">
    <ItemTitle item={item} />
    {replacementOrderId ? <>
      <p>{option.returnStatus === "RECEIVED" ? t("استلمنا القطعة المرتجعة.", "Return received.") :
        t("سُجّل الإرجاع. أُرسل طلب البديل للتجهيز.", "Return registered. Your replacement is queued for dispatch.")}</p>
      <LocalLink className="ac-secondary" href={accountPath("tracking", replacementOrderId)}>
        {t("تتبّع البديل", "Track replacement")} <bdi>#{replacementOrderId.slice(-8)}</bdi>
      </LocalLink>
    </> : !option.eligible ? <p>{reason && reasons[reason] ? t(...reasons[reason]) :
      t("هذه القطعة غير مؤهّلة للاستبدال الفوري.", "This item is not eligible for instant exchange.")}</p> :
    <form onSubmit={event => {
      event.preventDefault();
      if (!valid) return;
      const fields = new FormData(event.currentTarget);
      const input = {
        orderId, lineIndex, size, color,
        unused: fields.has("unused"), tags: fields.has("tags"), packaging: fields.has("packaging"),
      };
      void run(() => request({ variables: { input } }), t("تم تسجيل الاستبدال.", "Exchange registered."), reload);
    }}>
      {deadline && <p>{t("متاح حتى", "Available until")} <bdi>{localTime(deadline, locale)}</bdi></p>}
      <fieldset disabled={pending}>
        <legend>{t("اختر بديلًا لقطعة واحدة", "Choose a replacement for one unit")}</legend>
        <div className="ac-fields">
          {sizes.length > 0 && <label>{text("chooseSize")}
            <select value={size} onChange={event => setSize(event.target.value)} required>
              <option value="">—</option>{sizes.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>}
          {colors.length > 0 && <label>{text("chooseColor")}
            <select value={color} onChange={event => setColor(event.target.value)} required>
              <option value="">—</option>{colors.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>}
        </div>
        {conditions.map(([name, title]) => <label key={name} className="ac-choice">
          <input type="checkbox" name={name} required />{title}
        </label>)}
        <button className="ac-primary" disabled={!valid}>{t("تسجيل الإرجاع وطلب البديل", "Register return and request replacement")}</button>
      </fieldset>
    </form>}
    {feedback}
  </section>;
}

export default function ExchangePanel({ customerId, orderId, refresh }: {
  customerId: string; orderId: string; refresh: () => Promise<unknown>;
}) {
  const { t } = useAccountText();
  const order = useQuery(GET_MY_ORDERS, { variables: { customerId, orderId, details: true }, fetchPolicy: "no-cache" });
  const options = useQuery(EXCHANGES, { variables: { orderId }, fetchPolicy: "no-cache", notifyOnNetworkStatusChange: false });
  if (order.error || options.error) return <Retry retry={() => Promise.all([order.refetch(), options.refetch()])} />;
  if (!order.data || !options.data) return <Loading />;
  const items = order.data.GetMyOrder?.[0]?.products ?? [];
  if (!items.length) return <Empty>{t("لا توجد قطع قابلة للاستبدال.", "No items to exchange.")}</Empty>;
  return <>
    <h2>{t("استبدال فوري", "Instant exchange")}</h2>
    <p>{t("للقطع المؤهّلة، نبدأ تجهيز البديل إلى عنوان الطلب الأصلي دون انتظار وصول المرتجع. لا يترتب على الاستبدال ردّ للمبلغ.",
      "For eligible items we prepare the replacement for your original address before receiving your return. Exchanges do not include a refund.")}</p>
    {options.data.exchangeOptions.map(option => {
      const item = items[option.lineIndex];
      return item && <ExchangeLine key={option.lineIndex} {...{ item, option, orderId }}
        reload={() => Promise.all([options.refetch(), refresh()])} />;
    })}
  </>;
}
