import { useState } from "react";
import { useMutation } from "@apollo/client/react";
import { label, time, type Translate } from "../Gulf/format";
import { RECORD, RECEIVE, SCHEDULE, TRANSITION, type OrderDetails, type Delivery } from "./operations";
import { asDraft, validateWindows, windowLimit, type WindowDraft } from "./windows";
import styles from "./delivery.module.css";

type ActionProps = {
  order: OrderDetails;
  delivery: Delivery;
  t: Translate;
  locale: string;
  submit: (run: () => Promise<{ data?: { result: object | null } | null }>) => void;
};

function Windows({ delivery, order, t, locale, submit }: ActionProps) {
  const [publish] = useMutation(SCHEDULE);
  const { arrival, slots, revision, canSchedule } = delivery;
  const [drafts, setDrafts] = useState<WindowDraft[]>(() => (arrival ? [arrival, ...slots] : slots).map(asDraft));
  const [error, setError] = useState("");
  const message = {
    count: t("يمكن نشر ثمانية مواعيد كحد أقصى.", "Publish up to eight windows."),
    range: t("اختر أوقاتًا صالحة خلال التسعين يومًا القادمة.", "Choose valid times within the next 90 days."),
    duration: t("مدة كل موعد من 15 دقيقة إلى 24 ساعة.", "Each window must last 15 minutes to 24 hours."),
    overlap: t("يجب ألا تتداخل المواعيد.", "Delivery windows must not overlap."),
  };
  if (!arrival && !canSchedule) return null;
  return <section>
    <h3>{t("موعد الوصول", "Arrival window")}</h3>
    <p>{arrival
      ? <bdi>{time(arrival.start, locale)} – {time(arrival.end, locale)}</bdi>
      : t("لم يحدّد بعد", "No confirmed time yet")} · <bdi>{Intl.DateTimeFormat().resolvedOptions().timeZone}</bdi></p>
    {canSchedule && <form onSubmit={event => {
      event.preventDefault();
      const check = validateWindows(drafts);
      if ("issue" in check) { setError(message[check.issue]); return; }
      if (!drafts.length && !window.confirm(t("هل تريد إلغاء جميع المواعيد؟", "Clear the assigned window and all alternatives?"))) return;
      setError("");
      submit(() => publish({ variables: { orderId: order.id, revision, windows: check.windows } }));
    }}>
      <p>{t("الموعد الأول مؤكّد. يمكن للعميل اختيار أحد البدائل حتى بدء موعده.", "The first window is confirmed. Customers can switch to an alternative until their window starts.")}</p>
      {drafts.map((draft, index) => <div key={index} className={styles.range}>
        <strong>{index ? t("بديل", "Option") + " " + index : t("المؤكّد", "Assigned")}</strong>
        {(["start", "end"] as const).map(field => <label key={field}>
          {field === "start" ? t("من", "From") : t("إلى", "To")}
          <input type="datetime-local" value={draft[field]} dir="ltr" required onChange={event => {
            const value = event.currentTarget.value;
            setDrafts(previous => previous.map((slot, i) => index === i ? { ...slot, [field]: value } : slot));
          }} />
        </label>)}
        <button type="button" onClick={() => setDrafts(drafts.filter((_, i) => i !== index))}>
          {t("حذف", "Remove")}
        </button>
      </div>)}
      {error && <p role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="button" disabled={drafts.length >= windowLimit}
          onClick={() => setDrafts([...drafts, { start: "", end: "" }])}>{t("إضافة موعد", "Add window")}</button>
        {(drafts.length > 0 || arrival) && <button type="submit">{drafts.length ? t("نشر المواعيد", "Publish windows") : t("إلغاء المواعيد", "Clear windows")}</button>}
      </div>
    </form>}
  </section>;
}

function Parcel({ order, delivery, t, submit }: ActionProps) {
  const [record] = useMutation(RECORD);
  const shipment = delivery.shipments[0];
  const [carrier, setCarrier] = useState(shipment?.carrier || "DHL");
  const [trackingNumber, setTrackingNumber] = useState(shipment?.trackingNumber || "");
  const [stage, setStage] = useState("");
  if (!delivery.canRecordStage || !delivery.allowedStages.length) return null;
  return <section>
    <h3>{t("تحديث من شركة الشحن", "Carrier update")}</h3>
    <form onSubmit={event => {
      event.preventDefault();
      submit(() => record({ variables: { orderId: order.id, revision: delivery.revision, carrier, trackingNumber, stage } }));
    }}>
      <div className={styles.range}>
        <label>{t("الناقل", "Carrier")}
          <select value={carrier} disabled={Boolean(shipment)} onChange={event => setCarrier(event.currentTarget.value)}>
            {["DHL", "UPS", "FEDEX"].map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>{t("رقم التتبع", "Tracking number")}
          <input dir="ltr" required value={trackingNumber} readOnly={Boolean(shipment)} pattern={"[A-Z0-9\\-]{5,48}"}
            minLength={5} maxLength={48} onChange={event => setTrackingNumber(event.currentTarget.value.toUpperCase())} />
        </label>
        <label>{t("المرحلة المؤكدة", "Verified stage")}
          <select required value={stage} onChange={event => setStage(event.currentTarget.value)}>
            <option value="">{t("اختر مرحلة", "Select stage")}</option>
            {delivery.allowedStages.map(value => <option key={value} value={value}>{label(value, t)}</option>)}
          </select>
        </label>
      </div>
      <button type="submit">{t("تسجيل المرحلة", "Record stage")}</button>
    </form>
  </section>;
}

function ExchangeReceipt({ order, t, locale, submit }: ActionProps) {
  const [receive] = useMutation(RECEIVE);
  const { exchange } = order;
  if (!exchange) return null;
  return <section>
    <h3>{t("استبدال فوري", "Instant exchange")}</h3>
    <p>{t("الطلب الأصلي", "Original order")} <bdi>{exchange.originalOrder}</bdi> · {t("البند", "Line")} {exchange.lineIndex + 1}</p>
    {exchange.receivedAt ? <p>{t("وردت القطعة", "Original received")} · {time(exchange.receivedAt, locale)}</p>
      : exchange.status === "REQUESTED" && <form onSubmit={event => {
        event.preventDefault();
        submit(() => receive({ variables: { replacementOrderId: order.id } }));
      }}>
        <p>{t("مهلة الإرجاع", "Return deadline")} · {time(exchange.deadline, locale)}</p>
        <p>{t("يمكن شحن البديل الآن. تسجيل الاستلام لا يردّ المبلغ ولا يضيف القطعة إلى المخزون.", "The replacement can ship now. Recording receipt does not issue a refund or restock the item.")}</p>
        <label className={styles.check}><input type="checkbox" required />{t("استلم المستودع القطعة الأصلية.", "The warehouse received the original unit.")}</label>
        <button type="submit">{t("تأكيد الاستلام", "Confirm return receipt")}</button>
      </form>}
  </section>;
}

export default function DeliveryActions(props: ActionProps) {
  const { order, delivery, t, submit } = props;
  const [update] = useMutation(TRANSITION);
  const next = order.orderStatus === "PENDING" ? "SHIPPED" : order.orderStatus === "SHIPPED" ? "DELIVERED" : null;
  const local = !order.isGulf && !order.isCjSandbox && ["PAID", "CASH_ON_DELIVERY"].includes(order.paymentStatus);
  return <>
    <p>{t("حالة الشحنة", "Shipment status")} · <strong>{label(delivery.stage, t)}</strong></p>
    {delivery.shipments.map(shipment => <p key={shipment.carrier + shipment.trackingNumber}>
      <bdi>{shipment.carrier} / {shipment.trackingNumber}</bdi> · {label(shipment.status, t)}
    </p>)}
    {local && next && <button type="button" className={styles.primary} onClick={() => {
      const confirmed = next === "SHIPPED"
        ? t("هل شُحنت منتجات هذا الطلب بالفعل؟", "Have the products in this order shipped?")
        : t("هل تأكدت من تسليم هذا الطلب للعميل؟", "Has delivery to the customer been verified?");
      if (window.confirm(confirmed)) submit(() => update({ variables: { orderId: order.id, paymentStatus: order.paymentStatus, orderStatus: next } }));
    }}>{next === "SHIPPED" ? t("تأكيد الشحن", "Mark shipped") : t("تأكيد التسليم", "Mark delivered")}</button>}
    {order.isCjSandbox ? <p>{t("يتولّى CJ تحديث مراحل الشحن التجريبية.", "CJ manages these sandbox shipment stages.")}</p> : <>
      <ExchangeReceipt {...props} />
      <Parcel {...props} />
      <Windows {...props} />
    </>}
  </>;
}
