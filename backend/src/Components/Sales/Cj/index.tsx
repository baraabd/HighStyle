"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useApolloClient, useQuery } from "@apollo/client/react";
import { Activity, Box, RefreshCw, RotateCcw, Truck } from "react-feather";
import { GET_USER, isAccessDenied, type Me } from "@/GraphQL/Queries/userQueries";
import { time, type Translate } from "../Gulf/format";
import Catalog from "./Catalog";
import Control from "./Control";
import Orders from "./Orders";
import Returns from "./Returns";
import { refreshInterval } from "./actions";
import { phase } from "./format";
import { OVERVIEW, mutations, type Execute, type Overview } from "./operations";
import styles from "./cj.module.css";

type Language = { locale: string; t: Translate };

function Attempts({ attempts, t, locale }: Language & Pick<Overview, "attempts">) {
  return <section className={styles.panel}>
    <h2>{t("آخر محاولات الإرسال", "Recent dispatch attempts")}</h2>
    {!attempts.length && <p>{t("لا توجد محاولات إرسال بعد.", "No dispatch attempts yet.")}</p>}
    <ol className={styles.history}>{attempts.map(item => <li key={item.id}>
      <div className={styles.spread}>
        <strong><bdi>#{item.orderId}</bdi></strong>
        <span className={item.status === "SUCCESS" ? styles.tag : styles.alert}>{phase(item.status, t)}</span>
      </div>
      <div className={styles.spread}>
        <span>{t("المحاولة", "Attempt")} {item.attemptNo} · {time(item.createdAt, locale)}</span>
        {item.durationMs != null && <bdi>{item.durationMs} ms</bdi>}
        {item.errorCode && <bdi className={styles.alert}>{item.errorCode}</bdi>}
      </div>
    </li>)}</ol>
  </section>;
}

type Section = "catalog" | "orders" | "returns" | "attempts";

function Workspace({ t, locale, orderId }: Language & { orderId?: string }) {
  const [section, setSection] = useState<Section>(orderId ? "orders" : "catalog");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const lock = useRef(false);
  const client = useApolloClient();
  const { data, error, loading, refetch, startPolling, stopPolling } = useQuery(OVERVIEW, {
    fetchPolicy: "no-cache", notifyOnNetworkStatusChange: false,
    skipPollAttempt: () => document.visibilityState !== "visible" || lock.current,
  });
  const denied = isAccessDenied(error);
  const snapshot = error ? null : data?.cjOperations;
  const interval = snapshot && refreshInterval(snapshot);
  useEffect(() => {
    if (!interval) return;
    startPolling(interval);
    return stopPolling;
  }, [interval, startPolling, stopPolling]);

  async function refresh() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setFeedback("");
    try { await refetch(); } catch { /* The query reports its error in the view. */ }
    finally { lock.current = false; setBusy(false); }
  }

  const execute: Execute = async (name, variables) => {
    if (lock.current || !snapshot) return false;
    lock.current = true;
    setBusy(true);
    setFeedback("");
    let accepted = false;
    try {
      const result = await client.mutate<{ result: boolean | { id: string } }>({
        mutation: mutations[name], variables, fetchPolicy: "no-cache",
      });
      accepted = Boolean(result.data?.result);
      setFeedback(accepted ? {
        sync: t("أُضيفت المزامنة إلى قائمة الانتظار. ستظهر النتيجة في آخر المزامنات.", "Sync queued. Follow its progress in recent syncs."),
        simulate: t("أُرسل طلب المحاكاة. انتظر تأكيد المرحلة.", "Simulation requested. Wait for the stage to update."),
        pause: t("حُفظ قرار الإرسال وسُجّل في سجل التدقيق.", "Dispatch setting saved and audited."),
        review: t("حُفظ قرار المراجعة. راجع حالة الإرجاع للتأكد من النتيجة.", "Review submitted. Check the return status for the outcome."),
      }[name] : t("تعذّر تنفيذ الإجراء. راجع الحالة الحالية.", "Request declined. Review the current status."));
    } catch (issue) {
      setFeedback(isAccessDenied(issue) ? t("ليس لديك صلاحية تنفيذ الإجراء.", "Insufficient permission for this action.") :
        t("لم نتمكن من تأكيد النتيجة. تحقّق من الحالة قبل إعادة المحاولة.", "Outcome unconfirmed. Verify the current status before retrying."));
    } finally {
      try { await refetch(); } catch { setFeedback(t("تعذّر استرجاع آخر حالة. حدّث البيانات قبل المتابعة.", "Refresh failed. Reload the current status before continuing.")); }
      lock.current = false;
      setBusy(false);
    }
    return accepted;
  };
  const panel = { locale, t, execute };
  const sections = [
    ["catalog", Box, t("الكتالوج", "Catalog")],
    ["orders", Truck, t("الطلبات", "Orders")],
    ["returns", RotateCcw, t("المرتجعات", "Returns")],
    ["attempts", Activity, t("سجل الإرسال", "Dispatch log")],
  ] as const;

  return <main className={styles.console} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale}>
    <header className={styles.banner}>
      <div>
        <span dir="ltr">CJ DROPSHIPPING · SANDBOX</span>
        <h1>{t("مستودعات أوروبا", "European warehouses")}</h1>
        <p>{t("بيئة اختبار للطلبات. لا تُشحن طرود حقيقية ولا يُخصم رصيد المورّد.", "Test orders only. No parcels ship and no supplier balance is charged.")}</p>
      </div>
      {!denied && <button type="button" onClick={refresh} disabled={loading || busy}>
        <RefreshCw size={16} aria-hidden />{t("تحديث العمليات", "Refresh operations")}
      </button>}
    </header>
    <div role="status" aria-live="polite" className={styles.feedback}>
      {busy || loading ? t("جارٍ التحديث…", "Updating…") : feedback}
    </div>
    {error ? <p role="alert" className={styles.notice}>{denied ?
      t("تقتصر العمليات على مسؤولي الشركة المرتبطة بحساب CJ.", "Requires administrator access for the company connected to CJ.") :
      t("تعذّر تحميل العمليات. تحقّق من الاتصال وإعدادات CJ ثم أعد المحاولة.", "Operations unavailable. Check your connection and CJ settings, then retry.")}</p> :
      snapshot && <fieldset disabled={busy} aria-busy={busy}>
        <Control key={snapshot.revision} data={snapshot} execute={execute} t={t} />
        <div className={styles.nav} role="group" aria-label={t("أقسام عمليات المورّد", "Supplier operations")}>
          {sections.map(([key, Icon, text]) => <button key={key} type="button" aria-pressed={section === key}
            onClick={() => { setSection(key); setFeedback(""); }}><Icon size={16} aria-hidden />{text}</button>)}
        </div>
        {section === "catalog" && <Catalog runs={snapshot.runs} {...panel} />}
        {section === "orders" && <Orders orderId={orderId} orders={snapshot.orders} {...panel} />}
        {section === "returns" && <Returns {...panel} />}
        {section === "attempts" && <Attempts attempts={snapshot.attempts} t={t} locale={locale} />}
      </fieldset>}
  </main>;
}

export default function CjOperations({ orderId }: { orderId?: string }) {
  const locale = usePathname().startsWith("/ar/") ? "ar" : "en";
  const t: Translate = (ar, en) => locale === "ar" ? ar : en;
  const { data } = useQuery<Me>(GET_USER, { fetchPolicy: "cache-only" });
  if (data?.me?.role !== "Admin") return <main className={styles.console}><p role="alert">
    {t("تحتاج إلى صلاحية مسؤول لإدارة المورّد.", "Administrator access is required to manage this supplier.")}
  </p></main>;
  return <Workspace orderId={orderId} locale={locale} t={t} />;
}
