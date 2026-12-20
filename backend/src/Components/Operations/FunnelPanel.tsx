"use client";

import { useEffect, useId, useRef } from "react";
import { gql, type TypedDocumentNode } from "@apollo/client";
import { useQuery } from "@apollo/client/react";
import { AlertTriangle, RefreshCw } from "react-feather";
import { isAccessDenied } from "@/GraphQL/Queries/userQueries";
import type { FunnelSample } from "../../../../API/Domain/checkoutFunnel";
import css from "./funnel.module.css";

const ALERTS: TypedDocumentNode<{ checkoutBottlenecks: FunnelSample[] }> = gql`
  query CheckoutBottlenecks {
    checkoutBottlenecks { step dimension segment attempts exits previousAttempts previousExits }
  }
`;
const interval = 5 * 60_000;

function AlertRow({ row, arabic }: { row: FunnelSample; arabic: boolean }) {
  const locale = arabic ? "ar" : "en";
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const point = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, signDisplay: "always" });
  const current = row.exits / row.attempts;
  const previous = row.previousExits / row.previousAttempts;
  const step = row.step === "SETUP"
    ? (arabic ? "فتح بوابة الدفع" : "Opening the gateway")
    : (arabic ? "إكمال الدفع" : "Completing payment");
  const cohort = {
    ALL: arabic ? "كل المحاولات" : "All attempts",
    POSTAL: arabic ? "الرمز البريدي" : "Postal code",
    GATEWAY: arabic ? "بوابة الدفع" : "Gateway",
  }[row.dimension];

  function comparison(label: string, rate: number, exits: number, attempts: number) {
    return <div className={css.rate}>
      <span>{label}</span>
      <span className={css.track} aria-hidden="true"><span style={{ width: rate * 100 + "%" }} /></span>
      <strong><bdi>{percent.format(rate)}</bdi></strong>
      <bdi dir="ltr">{exits.toLocaleString(locale)} / {attempts.toLocaleString(locale)}</bdi>
    </div>;
  }

  return <li className={css.row}>
    <div className={css.top}>
      <strong>{step}</strong>
      <span className={css.rise}><bdi>{point.format((current - previous) * 100)}</bdi> {arabic ? "نقطة مئوية" : "pp"}</span>
    </div>
    <div>{cohort}{row.dimension !== "ALL" && <> · <bdi dir="ltr">{row.segment}</bdi></>}</div>
    <div className={css.rates}>
      {comparison(arabic ? "الآن" : "Current", current, row.exits, row.attempts)}
      {comparison(arabic ? "سابقًا" : "Previous", previous, row.previousExits, row.previousAttempts)}
    </div>
    <p>{row.dimension === "POSTAL"
      ? (arabic ? "راجع شروط التوصيل والتحقق من العنوان في هذه المنطقة." : "Check delivery rules and address validation for this area.")
      : row.step === "SETUP"
        ? (arabic ? "راجع أخطاء إنشاء جلسة الدفع وانتهاء الحجز." : "Check payment session errors and reservation expiry.")
        : (arabic ? "راجع حالات رفض الدفع والجلسات المنتهية." : "Review payment declines and expired sessions.")}</p>
  </li>;
}

export default function FunnelPanel({ arabic }: { arabic: boolean }) {
  const title = useId();
  const hiddenAt = useRef(0);
  const { data, error, loading, refetch } = useQuery(ALERTS, {
    fetchPolicy: "no-cache", pollInterval: interval,
    skipPollAttempt: () => typeof document === "undefined" || document.hidden,
    notifyOnNetworkStatusChange: true,
  });
  useEffect(() => {
    function resume() {
      if (document.hidden) hiddenAt.current = Date.now();
      else if (Date.now() - hiddenAt.current >= interval) void refetch().catch(() => undefined);
    }
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [refetch]);

  const alerts = error ? undefined : data?.checkoutBottlenecks;
  const denied = error && isAccessDenied(error);
  return <section className={css.panel} aria-labelledby={title} dir={arabic ? "rtl" : "ltr"}>
    <div className={css.top}>
      <h2 id={title}>{arabic ? "تنبيهات إتمام الشراء" : "Checkout alerts"}</h2>
      {!denied && <button type="button" disabled={loading} onClick={() => void refetch().catch(() => undefined)}>
        <RefreshCw aria-hidden size={15} />{arabic ? "تحديث" : "Refresh"}
      </button>}
    </div>
    <div role="status" aria-atomic="true">
      {denied ? (arabic ? "يلزم إذن عرض المبيعات." : "View Sales permission required.")
        : error ? (arabic ? "تعذّر تحديث التنبيهات. أعد المحاولة." : "Alerts could not be refreshed. Try again.")
          : !alerts ? (arabic ? "جارٍ تحليل الطلبات…" : "Checking orders…")
            : alerts.length ? <strong className={css.signal}>
              <AlertTriangle size={17} aria-hidden />{arabic ? "ارتفاع في معدل الخروج" : "Exit rate increased"} · {alerts.length}
            </strong>
              : (arabic ? "لا توجد زيادة تستوفي شروط التنبيه حتى الآن." : "No increase meets the alert criteria yet.")}
    </div>
    {alerts && alerts.length > 0 && <ul className={css.rows}>
      {alerts.map(row => <AlertRow key={[row.step, row.dimension, row.segment].join("/")} row={row} arabic={arabic} />)}
    </ul>}
    {!denied && <details>
      <summary>{arabic ? "كيف تُحتسب التنبيهات؟" : "How alerts work"}</summary>
      <p>{arabic
        ? "نحسب المحاولات الفاشلة بعد حجز المنتج عند فتح بوابة الدفع أو إكمال الدفع. نقارن نسبتها في فترتين متتاليتين، مدة كل منهما ٢٤ ساعة. نستبعد آخر ساعة والطلبات المعلّقة. يظهر التنبيه عند زيادة ١٥ نقطة مئوية أو أكثر، مع ٢٠ محاولة و٥ عملاء على الأقل في كل فترة. تتحدّث النتائج كل ٥ دقائق أثناء العرض."
        : "We count failed checkouts at gateway setup or payment after stock reservation. We compare exit rates across consecutive 24-hour periods, excluding pending orders and the latest hour. Alerts require a rise of at least 15 percentage points with at least 20 attempts and 5 customers in each period. Results refresh every 5 minutes while visible."}</p>
    </details>}
  </section>;
}
