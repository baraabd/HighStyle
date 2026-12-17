"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useApolloClient, useQuery } from "@apollo/client";
import { RefreshCw, RotateCcw, Truck } from "react-feather";
import { isAccessDenied, GET_USER } from "@/GraphQL/Queries/userQueries";
import { needsReview, shippingDeadline } from "./actions";
import { label, money, time, type Translate } from "./format";
import { mutations, OPERATIONS, type Execute, type Journey, type SyncRun } from "./operations";
import Fulfillment from "./Fulfillment";
import ReturnReview from "./ReturnReview";
import styles from "./gulf.module.css";

type Language = { locale: string; t: Translate };

function Catalog({ runs, locale, t, execute }: Language & { runs: SyncRun[]; execute: Execute }) {
  const latest = runs[0];
  return <section className={styles.catalog}>
    <div className={styles.toolbar}>
      <div>
        <h2>{t("كتالوج المورّد", "Supplier catalog")}</h2>
        {latest ? <p>{label(latest.status, t)} · <bdi>{latest.source}</bdi> · {latest.count} {t("صنف", "SKUs")} · {time(latest.updatedAt, locale)}</p>
          : <p>{t("لا توجد عمليات مزامنة بعد.", "No sync history yet.")}</p>}
      </div>
      <button type="button" className={styles.primary} disabled={runs.some(run => run.status === "RUNNING")}
        onClick={() => void execute("syncGulfCatalog", {})}>
        <RefreshCw aria-hidden size={16} />{t("مزامنة الكتالوج", "Sync catalog")}
      </button>
    </div>
    {latest?.errorCode && <p className={styles.warning}>{t("فشلت المزامنة", "Sync failed")} · <bdi>{latest.errorCode}</bdi></p>}
    {runs.length > 0 && <details>
      <summary>{t("سجل المزامنة", "Sync history")}</summary>
      <ol className={styles.runs}>
        {runs.map(run => <li key={run.id}>
          <span>{time(run.createdAt, locale)}</span>
          <bdi>{run.source}</bdi>
          <span>{label(run.status, t)} · {run.count} {t("صنف", "SKUs")}</span>
          {run.errorCode && <bdi>{run.errorCode}</bdi>}
        </li>)}
      </ol>
    </details>}
  </section>;
}

function Details({ order, locale, t, execute }: Language & { order: Journey; execute: Execute }) {
  const { returnRequest, orderId, paymentStatus } = order;
  return <article className={styles.details} id="gulf-details" aria-labelledby="gulf-reference" tabIndex={-1}>
    <div className={styles.toolbar}>
      <h2>{order.title} × {order.quantity}</h2>
      <bdi>{time(order.createdAt, locale)}</bdi>
    </div>
    <p id="gulf-reference">{t("الطلب", "Order")} <bdi>{orderId}</bdi></p>
    <dl className={styles.facts}>
      <div><dt>{t("مرجع المتجر", "Merchant reference")}</dt><dd>{order.bgOrderId}</dd></div>
      <div><dt>{t("الوجهة", "Destination")}</dt><dd>{order.country} · {label(order.orderStatus, t)}</dd></div>
      <div><dt>{t("حالة الدفع", "Payment")}</dt><dd>{label(paymentStatus, t)}</dd></div>
      <div><dt>{t("الإجمالي", "Order total")}</dt><dd>{money(order, order.amountMinor, locale)}</dd></div>
      <div><dt>{t("منه الشحن", "Shipping included")}</dt><dd>{money(order, order.shippingMinor, locale)}</dd></div>
      <div><dt>{t("المسترد", "Refunded")}</dt><dd>{money(order, order.refundedAmountMinor, locale)}</dd></div>
    </dl>
    {order.reconciliationPending && <p className={styles.warning} role="status">
      {t("المخزون محجوز بانتظار مطابقة الدفع. تحقّق من حالة العملية لدى مزوّد الدفع قبل الإرسال أو تحرير الحجز.",
        "Stock is held pending payment reconciliation. Check the payment provider before dispatching or releasing the reservation.")}
    </p>}
    {paymentStatus === "DISPUTED" && <p className={styles.warning}>{t("أوقف إجراءات الشحن والاسترداد لحين حل النزاع.", "Hold dispatch and refunds while the dispute is open.")}</p>}
    <Fulfillment order={order} locale={locale} t={t} execute={execute} />
    {order.deliveredAt && <p>{t("التسليم", "Delivered")} · {time(order.deliveredAt, locale)}
      {order.returnDeadline && <> — {t("مهلة الإرجاع", "Return deadline")} · {time(order.returnDeadline, locale)}</>}</p>}
    {returnRequest && <fieldset disabled={paymentStatus === "DISPUTED"}>
      <ReturnReview key={returnRequest.status} order={order} request={returnRequest} locale={locale} t={t} execute={execute} />
    </fieldset>}
  </article>;
}

type Filter = "all" | "attention" | "returns";
function Worklist({ orders, locale, t, execute }: Language & { orders: Journey[]; execute: Execute }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [orderId, setOrderId] = useState("");
  const [, refreshClock] = useState(0);
  const now = Date.now();
  const nextExpiry = Math.min(...orders.map(order => shippingDeadline(order.returnRequest)).filter(time => time > now));
  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) return;
    const timer = window.setTimeout(() => refreshClock(Date.now()), Math.max(0, nextExpiry - Date.now() + 1));
    return () => window.clearTimeout(timer);
  }, [nextExpiry]);
  const lists = {
    all: orders,
    attention: orders.filter(order => needsReview(order, now)),
    returns: orders.filter(order => order.returnRequest),
  };
  const names: Record<Filter, string> = {
    all: t("كل الطلبات", "All orders"), attention: t("تحتاج مراجعة", "Needs attention"), returns: t("المرتجعات", "Returns"),
  };
  const visible = lists[filter];
  const selected = visible.find(item => item.orderId === orderId) ?? visible[0];
  return <section>
    <div className={styles.toolbar}>
      <h2>{t("طلبات هذه الصفحة", "Orders on this page")}</h2>
      <div className={styles.actions} role="group" aria-label={t("تصفية الصفحة", "Filter this page")}>
        {(["all", "attention", "returns"] as const).map(key =>
          <button type="button" key={key} aria-pressed={key === filter} onClick={() => setFilter(key)}>{names[key]} · {lists[key].length}</button>)}
      </div>
    </div>
    {selected ? <div className={styles.workspace}>
      <div className={styles.list}>
        <a className="visually-hidden-focusable" href="#gulf-details">{t("انتقل إلى تفاصيل الطلب", "Skip to order details")}</a>
        {visible.map(order => <button key={order.orderId} type="button" aria-controls="gulf-details"
          aria-pressed={selected.orderId === order.orderId} onClick={() => setOrderId(order.orderId)}>
          <span><bdi>#{order.bgOrderId}</bdi> · {order.country}</span>
          <strong>{order.title}</strong>
          <span>{money(order, order.amountMinor, locale)} · {label(order.paymentStatus, t)}</span>
          <span className={lists.attention.includes(order) ? styles.attention : styles.status}>
            {order.returnRequest ? <RotateCcw aria-hidden size={14} /> : <Truck aria-hidden size={14} />}
            {order.returnRequest ? t("إرجاع", "Return") + " · " + label(order.returnRequest.status, t) : label(order.dispatchStatus, t)}
            {order.reconciliationPending
              ? <> · {t("بانتظار مطابقة الدفع", "Payment reconciliation pending")}</>
              : lists.attention.includes(order) && <> · {t("مراجعة", "Review")}</>}
          </span>
        </button>)}
      </div>
      <Details key={selected.orderId} order={selected} locale={locale} t={t} execute={execute} />
    </div> : <p className={styles.empty} role="status">{t("لا توجد طلبات مطابقة في هذه الصفحة.", "No matching orders on this page.")}</p>}
  </section>;
}

function Console({ locale, t }: Language) {
  const limit = 10;
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"saved" | "failed" | "uncertain" | null>(null);
  const lock = useRef(false);
  const client = useApolloClient();
  const { data, error, loading, refetch } = useQuery(OPERATIONS, {
    variables: { page, limit }, fetchPolicy: "no-cache", notifyOnNetworkStatusChange: true,
  });
  const denied = error?.graphQLErrors.some(isAccessDenied);
  const execute: Execute = async (name, variables) => {
    if (lock.current || loading || error) return;
    lock.current = true;
    setBusy(true);
    setStatus(null);
    try {
      const result = await client.mutate<Record<string, boolean | { status: string }>>({
        mutation: mutations[name], variables, fetchPolicy: "no-cache",
      });
      const value = result.data?.[name];
      setStatus(value && (value === true || value.status !== "FAILED") ? "saved" : "failed");
    } catch {
      setStatus("uncertain");
    } finally {
      try { await refetch(); } catch { setStatus("uncertain"); }
      lock.current = false;
      setBusy(false);
    }
  };
  function pageTo(value: number) {
    setStatus(null);
    setPage(value);
  }
  return <main className={styles.console} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
    <header className={styles.toolbar}>
      <div><span className={styles.kicker} dir="ltr">HIGHSTYLE / BRANDSGATEWAY</span><h1>{t("عمليات الخليج", "Gulf operations")}</h1></div>
      {!denied && <button type="button" disabled={busy || loading}
        onClick={() => { setStatus(null); void refetch().catch(() => undefined); }}>
        <RefreshCw aria-hidden size={16} />{t("تحديث البيانات", "Refresh data")}
      </button>}
    </header>
    <div className={styles.feedback} role="status" aria-live="polite">
      {busy ? t("جارٍ تنفيذ الإجراء…", "Processing…") : loading ? t("جارٍ التحديث…", "Refreshing…") :
        status === "saved" ? t("تمت المعالجة. راجع الحالة المحدّثة.", "Processed. Check the updated status.") :
        status === "failed" ? t("لم يكتمل الإجراء. راجع الحالة قبل المحاولة مجددًا.", "Action incomplete. Check status before retrying.") :
        status === "uncertain" ? t("تعذّر تأكيد النتيجة. تحقق من حالة العملية لدى المزوّد قبل إعادة المحاولة.", "Outcome unconfirmed. Verify the provider record before retrying.") : null}
    </div>
    {error ? <p role="alert" className={styles.warning}>{denied ?
      t("تقتصر هذه العمليات على مسؤولي المنصة.", "These operations require platform administrator access.") :
      t("تعذّر تحميل العمليات. تحقق من الاتصال وإعدادات الخادم ثم حدّث البيانات.", "Operations unavailable. Check your connection and server configuration, then refresh.")}</p> :
      !data ? <div aria-hidden className={styles.skeleton} /> :
      <fieldset disabled={busy || loading} aria-busy={busy || loading}>
        <Catalog runs={data.gulfSyncRuns} locale={locale} t={t} execute={execute} />
        <Worklist key={page} orders={data.gulfOperations} locale={locale} t={t} execute={execute} />
        <nav className={styles.pager} aria-label={t("صفحات الطلبات", "Order pages")}>
          <button type="button" disabled={page === 1} onClick={() => pageTo(page - 1)}>{t("السابق", "Previous")}</button>
          <span>{t("الصفحة", "Page")} {page}</span>
          <button type="button" disabled={data.gulfOperations.length < limit} onClick={() => pageTo(page + 1)}>{t("التالي", "Next")}</button>
        </nav>
      </fieldset>}
  </main>;
}

export default function GulfOperations() {
  const locale = usePathname()?.startsWith("/ar/") ? "ar" : "en";
  const t: Translate = (ar, en) => locale === "ar" ? ar : en;
  const { data } = useQuery<{ me: { role: string } }>(GET_USER, { fetchPolicy: "cache-only" });
  if (data?.me?.role !== "Admin") {
    return <main className={styles.console}><p role="alert">{t("يلزم حساب مسؤول المنصة.", "Platform administrator access required.")}</p></main>;
  }
  return <Console locale={locale} t={t} />;
}
