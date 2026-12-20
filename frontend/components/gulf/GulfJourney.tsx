import { useExperience } from "../storefront/Experience";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@apollo/client/react";
import { formatMoney, secureLink } from "../storefront/commerce";
import { JOURNEY, type Journey, type Shipment } from "./operations";
import { copyFor, returnState } from "./presentation";
import { RequestForm, ReturnSummary, ShipForm } from "./ReturnForms";
import css from "./gulf.module.css";

function timestamp(value: string, dates: Intl.DateTimeFormat) {
  return <time dateTime={value}>{dates.format(new Date(value))}</time>;
}

function Timeline({ shipment, locale, dates, parcel }: {
  shipment: Shipment; locale: string; dates: Intl.DateTimeFormat; parcel: string;
}) {
  const t = copyFor(locale);
  const { enabled, track: record } = useExperience();
  const link = secureLink(shipment.trackingUrl);
  const track = t("Track with carrier", "تتبّع لدى الناقل");
  const steps = [
    ["LABEL_CREATED", shipment.labelCreatedAt, t("Label created", "صدرت البوليصة")],
    ["PICKED_UP", shipment.pickedUpAt, t("Collected by carrier", "استلم الناقل الشحنة")],
    ["IN_TRANSIT", shipment.inTransitAt, t("In transit", "في الطريق")],
    ["CUSTOMS_CLEARANCE", shipment.customsClearanceAt, t("Customs clearance", "التخليص الجمركي")],
    ["OUT_FOR_DELIVERY", shipment.outForDeliveryAt, t("Out for delivery", "خرجت للتسليم")],
    ["DELIVERED", shipment.deliveredAt, t("Delivered", "تم التسليم")],
    ["EXCEPTION", shipment.exceptionAt, t("Delivery exception", "مشكلة في التوصيل")],
  ] as const;
  const events = steps.flatMap(([status, at, title]) => at && Number.isFinite(Date.parse(at)) ? [{ status, at, title }] : [])
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return <div>
    <div className={css.row}>
      <h3>{parcel} · <bdi>{shipment.carrier} · {shipment.trackingNumber}</bdi></h3>
      {link && <a className="hs-text-button" href={link} target="_blank" rel="noopener noreferrer"
        aria-label={`${track} · ${parcel} · ${shipment.carrier}`}>{track}</a>}
    </div>
    {enabled && link && shipment.status !== "DELIVERED" && <a href={link} target="_blank" rel="noopener noreferrer"
      className="hs-text-button" onClick={() => record("notice_action")}>
      {t("Check rescheduling or address changes with the carrier ↗", "تحقّق من خيارات تأجيل التسليم أو تغيير العنوان لدى الناقل ↗")}
    </a>}
    <ol className={css.timeline}>
      {events.map(({ status, at, title }) => <li key={status} aria-current={status === shipment.status ? "step" : undefined}>
        <span>{title}</span>{timestamp(at, dates)}
      </li>)}
    </ol>
  </div>;
}

function Returns({ journey, locale, dates, refresh }: {
  journey: Journey; locale: string; dates: Intl.DateTimeFormat; refresh: () => Promise<unknown>;
}) {
  const t = copyFor(locale);
  const [now, setNow] = useState(Date.now);
  const details = journey.returnRequest;
  const state = returnState(journey, now);
  const expires = typeof state === "string" ? 0 : Date.parse(state.deadline);
  useEffect(() => {
    if (!expires) return;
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
  }, [expires]);
  if (state === "review") return <p className={css.notice} role="status">
    {t("Your payment is under review. Returns are on hold.", "دفعتك قيد المراجعة. أُوقفت إجراءات الإرجاع مؤقتًا.")}</p>;
  if (state === "unpaid") return <p>
    {t("A settled payment is required before requesting or shipping a return.", "يشترط تأكيد السداد قبل طلب الإرجاع أو شحنه.")}</p>;
  if (state === "excluded") return <p>{t("Pre-owned or excluded items cannot be returned automatically.",
    "لا يمكن إرجاع القطع المستعملة أو المستثناة تلقائيًا.")}</p>;
  if (state === "undelivered") return <p>{t("The 14-day return period starts when delivery of all parcels is confirmed.",
    "تبدأ مهلة الإرجاع البالغة ١٤ يومًا بعد تأكيد تسليم جميع الطرود.")}</p>;
  if (state === "closed") return <p className={css.notice} role="status">
    {t("The 14-day return window has closed. Do not ship.", "انتهت مهلة الإرجاع البالغة ١٤ يومًا. لا تشحن القطعة.")}</p>;
  if (state === "incomplete") return <p className={css.notice} role="alert">
    {t("Return instructions are incomplete. Do not ship. Contact support.", "بيانات الإرجاع غير مكتملة. لا تشحن القطعة وتواصل مع الدعم.")}</p>;
  const dispatch = state !== "history" && state.dispatch;
  return <>
    {state !== "history" && <div className={css.notice}>
      <strong>{t(`${state.left.days}d ${state.left.hours}h ${state.left.minutes}m left`,
        `متبقٍ ${state.left.days} يوم و${state.left.hours} ساعة و${state.left.minutes} دقيقة`)}</strong>
      <p>{t("Request and dispatch within 14 days, by", "اطلب الإرجاع واشحن القطعة خلال ١٤ يومًا، قبل")} {timestamp(state.deadline, dates)}</p>
    </div>}
    {details ? <ReturnSummary t={t} details={details} dispatch={dispatch}
      money={minor => formatMoney(minor / journey.scale, locale, journey.currency)} />
      : <RequestForm journey={journey} t={t} refresh={refresh} />}
    {dispatch && <ShipForm journey={journey} t={t} refresh={refresh} />}
  </>;
}

export default function GulfJourney({ orderId, locale }: { orderId: string; locale: string }) {
  const t = copyFor(locale);
  const dates = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }), [locale]);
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
        {journey.shipments.length ? journey.shipments.map((shipment, index, parcels) =>
          <Timeline shipment={shipment} locale={locale} dates={dates} key={shipment.carrier + shipment.trackingNumber}
            parcel={t(`Parcel ${index + 1} of ${parcels.length}`, `الطرد ${index + 1} من ${parcels.length}`)} />)
          : <p>{t("Tracking will appear when the shipping label is issued.", "يظهر رقم التتبع عند إصدار بوليصة الشحن.")}</p>}
        <Returns journey={journey} locale={locale} dates={dates} refresh={refetch} />
      </>}
  </section>;
}
