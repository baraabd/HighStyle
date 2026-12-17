import { useEffect, useState } from "react";
import { useQuery } from "@apollo/client";
import { formatMoney, secureLink } from "../storefront/commerce";
import { JOURNEY, type Journey, type Shipment } from "./operations";
import { copyFor, returnTime } from "./presentation";
import { RequestForm, ReturnSummary, ShipForm } from "./ReturnForms";
import css from "./gulf.module.css";

function timestamp(value: string, locale: string) {
  return <time dateTime={value}>{new Intl.DateTimeFormat(locale, {
    dateStyle: "medium", timeStyle: "short",
  }).format(new Date(value))}</time>;
}

function Timeline({ shipment, locale }: { shipment: Shipment; locale: string }) {
  const t = copyFor(locale);
  const link = secureLink(shipment.trackingUrl);
  const steps = [
    ["LABEL_CREATED", shipment.labelCreatedAt, t("Label created", "صدرت البوليصة")],
    ["PICKED_UP", shipment.pickedUpAt, t("Collected by carrier", "استلم الناقل الشحنة")],
    ["IN_TRANSIT", shipment.inTransitAt, t("In transit", "في الطريق")],
    ["CUSTOMS_CLEARANCE", shipment.customsClearanceAt, t("Customs clearance", "التخليص الجمركي")],
    ["OUT_FOR_DELIVERY", shipment.outForDeliveryAt, t("Out for delivery", "خرجت للتسليم")],
    ["DELIVERED", shipment.deliveredAt, t("Delivered", "تم التسليم")],
    ["EXCEPTION", shipment.exceptionAt, t("Delivery exception", "مشكلة في التوصيل")],
  ] as const;
  const events = steps.flatMap(([status, at, title]) => at ? [{ status, at, title }] : [])
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return <div>
    <div className={css.row}>
      <strong><bdi>{shipment.carrier} · {shipment.trackingNumber}</bdi></strong>
      {link && <a className="hs-text-button" href={link} target="_blank" rel="noopener noreferrer">{t("Track with carrier", "تتبّع لدى الناقل")}</a>}
    </div>
    <ol className={css.timeline}>
      {events.map(({ status, at, title }) => <li key={status} aria-current={status === shipment.status ? "step" : undefined}>
        <span>{title}</span>{timestamp(at, locale)}
      </li>)}
    </ol>
  </div>;
}

function Returns({ journey, locale, refresh }: { journey: Journey; locale: string; refresh: () => Promise<unknown> }) {
  const t = copyFor(locale);
  const [now, setNow] = useState(Date.now);
  const details = journey.returnRequest;
  const deadline = details?.deadline ?? journey.returnDeadline;
  const timed = !details || ["REQUESTED", "APPROVED"].includes(details.status);
  const left = returnTime(deadline, now);
  const expires = deadline ? Date.parse(deadline) : 0;
  useEffect(() => {
    if (!Number.isFinite(expires) || expires <= 0 || !timed) return;
    let timer: number | undefined;
    function tick() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const current = Date.now();
      setNow(current);
      const remaining = expires - current;
      if (remaining > 0) timer = window.setTimeout(tick, remaining % 60_000 || 60_000);
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [expires, timed]);
  if (journey.paymentStatus === "DISPUTED") return <p className={css.notice} role="status">
    {t("Your payment is under review. Returns are on hold.", "دفعتك قيد المراجعة. أُوقفت إجراءات الإرجاع مؤقتًا.")}</p>;
  if (!details && journey.paymentStatus !== "CAPTURED") return <p>
    {t("A settled payment is required before requesting a return.", "يشترط تأكيد السداد قبل طلب الإرجاع.")}</p>;
  if (!details && !journey.returnable) return <p>{t("Pre-owned or excluded items cannot be returned automatically.",
    "لا يمكن إرجاع القطع المستعملة أو المستثناة تلقائيًا.")}</p>;
  if (!journey.deliveredAt) return <p>{t("The 14-day return period starts when delivery is confirmed.",
    "تبدأ مهلة الإرجاع البالغة ١٤ يومًا بعد تأكيد التسليم.")}</p>;
  return <>
    {timed && <div className={css.notice}>
      {left && deadline ? <>
        <strong>{t(`${left.days}d ${left.hours}h ${left.minutes}m left`, `متبقٍ ${left.days} يوم و${left.hours} ساعة و${left.minutes} دقيقة`)}</strong>
        <p>{t("Request and dispatch within 14 days, by", "اطلب الإرجاع واشحن القطعة خلال ١٤ يومًا، قبل")} {timestamp(deadline, locale)}</p>
      </> : <strong>{t("The 14-day return window has closed.", "انتهت مهلة الإرجاع البالغة ١٤ يومًا.")}</strong>}
    </div>}
    {details && <ReturnSummary t={t} details={details} money={minor => formatMoney(minor / journey.scale, locale, journey.currency)} />}
    {!details && left && <RequestForm journey={journey} t={t} refresh={refresh} />}
    {details?.status === "APPROVED" && left && details.rma && details.address &&
      <ShipForm journey={journey} t={t} refresh={refresh} />}
  </>;
}

export default function GulfJourney({ orderId, locale }: { orderId: string; locale: string }) {
  const t = copyFor(locale);
  const { data, error, loading, refetch } = useQuery(JOURNEY, {
    variables: { orderId }, fetchPolicy: "no-cache", notifyOnNetworkStatusChange: true,
  });
  const journey = data?.gulfJourney;
  return <section className={`hs-card ${css.journey} ${css.stack}`}>
    <div className={css.row}>
      <h2>{t("Delivery & returns", "الشحن والإرجاع")}</h2>
      <button className="hs-text-button" type="button" disabled={loading} onClick={() => void refetch().catch(() => undefined)}>
        {t("Refresh", "تحديث")}
      </button>
    </div>
    {loading && !journey ? <p role="status" className={css.skeleton}>{t("Checking delivery…", "جارٍ التحقق من الشحنة…")}</p>
      : error || !journey ? <p role="alert" className={css.error}>{t("Tracking could not load. Please retry.", "تعذّر تحميل التتبّع. أعد المحاولة.")}</p>
      : <>
        {journey.shipments.length ? journey.shipments.map(shipment =>
          <Timeline shipment={shipment} locale={locale} key={shipment.carrier + shipment.trackingNumber} />)
          : <p>{t("Tracking will appear when the shipping label is issued.", "يظهر رقم التتبع عند إصدار بوليصة الشحن.")}</p>}
        <Returns journey={journey} locale={locale} refresh={refetch} />
      </>}
  </section>;
}
