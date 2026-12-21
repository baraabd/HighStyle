import { useState } from "react";
import { useMutation, useQuery } from "@apollo/client/react";
import useVisibleRefresh from "../storefront/useVisibleRefresh";
import LocalLink from "../LocalLink";
import Icon from "../storefront/Icon";
import { RESCHEDULE, TRACKING, type Tracking } from "./documents";
import { secureLink } from "../storefront/commerce";
import { accountPath, localRange, localTime } from "./presentation";
import { Empty, Loading, Retry, useAccountText, useAction } from "./shared";

const stages: Record<string, [string, string]> = {
  PLACED: ["تم تسجيل الطلب", "Order placed"],
  PAYMENT_PENDING: ["بانتظار الدفع", "Waiting for payment"],
  PREPARING: ["قيد التجهيز", "Preparing your order"],
  LABEL_CREATED: ["صدرت بوليصة الشحن", "Shipping label created"],
  PICKED_UP: ["استلم الناقل الشحنة", "Collected by carrier"],
  IN_TRANSIT: ["قيد النقل", "In transit"],
  CUSTOMS_CLEARANCE: ["التخليص الجمركي", "Customs clearance"],
  OUT_FOR_DELIVERY: ["خرجت للتسليم", "Out for delivery"],
  DELIVERED: ["تم التسليم", "Delivered"],
  EXCEPTION: ["تأخير في الشحن", "Shipment exception"],
  CANCELED: ["أُلغي الطلب", "Order cancelled"],
};

function DeliveryWindows({ tracking, refresh }: { tracking: Tracking; refresh: () => Promise<unknown> }) {
  const { t, locale } = useAccountText();
  const [selection, select] = useState<{ slotId: string; revision: number }>();
  const [reschedule] = useMutation(RESCHEDULE, { fetchPolicy: "no-cache" });
  const { run, pending, feedback } = useAction();
  const { orderId, revision, arrival, slots, canReschedule } = tracking;
  const chosen = selection?.revision === revision && slots.some(s => s.id === selection.slotId) ? selection : null;
  const closed = ["CANCELED", "DELIVERED"].includes(tracking.stage);
  if (closed) return null;
  return <section className="ac-arrival">
    <span className="ac-kicker">{t("موعد الوصول", "Delivery window")}</span>
    <strong>{arrival ? <bdi>{localRange(arrival, locale)}</bdi> :
      t("سيظهر الموعد عند تأكيده من فريق الشحن", "The window will appear once confirmed by dispatch")}</strong>
    {(arrival || canReschedule) && <small>{t("بحسب توقيت جهازك", "Times shown in your time zone")} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</small>}
    {canReschedule && slots.length > 0 && <details>
      <summary>{t("إعادة جدولة التسليم", "Reschedule delivery")}</summary>
      <form onSubmit={event => {
        event.preventDefault();
        if (chosen) void run(async () => {
          await reschedule({ variables: { orderId, ...chosen } });
          select(undefined);
        }, t("تم تأكيد الموعد الجديد.", "Your new window is confirmed."), refresh);
      }}>
        <fieldset disabled={pending}>
          <legend>{t("اختر موعدًا جديدًا", "Select another window")}</legend>
          {slots.map(slot => <label key={slot.id} className="ac-choice">
            <input type="radio" name="window" checked={chosen?.slotId === slot.id}
              onChange={() => select({ slotId: slot.id, revision })} />
            <bdi>{localRange(slot, locale)}</bdi>
          </label>)}
          <button className="ac-primary" disabled={!chosen}>{t("تأكيد الموعد", "Confirm window")}</button>
        </fieldset>
      </form>
    </details>}
    {feedback}
  </section>;
}

export default function TrackingPanel({ orderId, sandbox }: { orderId: string; sandbox: boolean }) {
  const { locale, t, text } = useAccountText();
  const trackingQuery = useQuery(TRACKING, {
    variables: { orderId }, fetchPolicy: "no-cache", notifyOnNetworkStatusChange: false,
  });
  const { data, error, refetch } = trackingQuery;
  const tracking = data?.orderTracking;
  const finished = tracking && (!tracking.isPhysical || ["CANCELED", "DELIVERED"].includes(tracking.stage));
  useVisibleRefresh(trackingQuery, !finished, 30_000);
  if (error) return <Retry retry={refetch} />;
  if (!tracking) return <Loading />;
  if (!tracking.isPhysical) return <Empty>{t("طلب رقمي لا يحتاج إلى شحن.", "This digital order does not require shipping.")}</Empty>;
  const label = (stage: string) => stages[stage] ? t(...stages[stage]) : stage;
  return <>
    <div className="ac-row">
      <div aria-live="polite">
        <span className="ac-kicker">{t("حالة الشحنة", "Shipment status")}</span>
        <h2>{label(tracking.stage)}</h2>
      </div>
      <button className="ac-secondary" onClick={() => void refetch().catch(() => undefined)}>
        <Icon name="refresh" size={16} />{text("refresh")}
      </button>
    </div>
    {sandbox ? <section className="ac-arrival">
      <strong>{t("شحنة تجريبية", "Simulated shipment")}</strong>
      <small>{t("حالة الشحنة ورقم التتبع للاختبار فقط. لن تُرسل أي شحنة فعلية.", "Shipment updates and tracking numbers are for testing. No parcel will be sent.")}</small>
      {tracking.stage === "DELIVERED" && <LocalLink className="ac-link" href={accountPath("returns", orderId)} shallow scroll={false}>
        {t("مراجعة خيارات الإرجاع", "Review return options")}<Icon name="arrow" size={16} />
      </LocalLink>}
    </section> : <DeliveryWindows tracking={tracking} refresh={refetch} />}
    <div className="ac-route">
      <ol className="ac-timeline">
        {tracking.events.map(({ stage, at }, index) => <li key={stage + index}
          aria-current={index === tracking.events.length - 1 ? "step" : undefined}>
          <strong>{label(stage)}</strong>
          <time dateTime={at}>{localTime(at, locale)}</time>
        </li>)}
      </ol>
      <div className="ac-parcels">
        {tracking.shipments.map((parcel, index) => {
          const url = sandbox || parcel.carrier === "CJ" ? null : secureLink(parcel.trackingUrl);
          return <details key={index} open={index === 0}>
            <summary>{t("الشحنة", "Parcel")} {index + 1} · <bdi>{parcel.carrier || label(parcel.status)}</bdi></summary>
            {parcel.trackingNumber && <bdi>{parcel.trackingNumber}</bdi>}
            <span>{label(parcel.status)}</span>
            {url && <a className="ac-link" href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
              {t("تتبّع لدى الناقل", "Track with carrier")} ↗
            </a>}
          </details>;
        })}
        <small>{t("آخر تحديث للشحنة", "Last shipment update")}<br />{localTime(tracking.updatedAt, locale)}</small>
      </div>
    </div>
  </>;
}
