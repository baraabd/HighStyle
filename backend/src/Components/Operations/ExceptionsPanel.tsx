"use client";
import { useState } from "react";
import { gql, type TypedDocumentNode } from "@apollo/client";
import { useMutation, useQuery } from "@apollo/client/react";
import { AlertCircle, RefreshCw, Search } from "react-feather";
import { variantName, type StockLine } from "../../../../shared/stock";
import styles from "./ExceptionsPanel.module.css";

type SearchArgs = { orderId?: string; before?: string };
type Action = { orderId: string; lineId: string; reported: boolean };
const QUEUE: TypedDocumentNode<{ merchantStockLines: StockLine[] }, SearchArgs> = gql`
  query StockQueue($orderId: ID, $before: ID) {
    merchantStockLines(orderId: $orderId, before: $before) {
      orderId lineId title quantity size color reported requestedProductId requestedTitle
      alternatives { productId title size color }
    }
  }
`;
const MARK: TypedDocumentNode<{ markStockException: boolean }, Action> = gql`
  mutation MarkStock($orderId: ID!, $lineId: ID!, $reported: Boolean!) {
    markStockException(orderId: $orderId, lineId: $lineId, reported: $reported)
  }
`;

export default function ExceptionsPanel({ arabic }: { arabic: boolean }) {
  const t = (ar: string, en: string) => arabic ? ar : en;
  const [input, setInput] = useState("");
  const [args, setArgs] = useState<SearchArgs>({});
  const [confirm, setConfirm] = useState<string>();
  const [status, setStatus] = useState("");
  const { data, loading, error, refetch } = useQuery(QUEUE, {
    variables: args, fetchPolicy: "no-cache", notifyOnNetworkStatusChange: true,
    pollInterval: 120_000,
    skipPollAttempt: () => typeof document === "undefined" || document.hidden || Boolean(confirm),
  });
  const [mark, { loading: saving }] = useMutation(MARK);
  const lines = data?.merchantStockLines ?? [];
  const busy = loading || saving;
  const show = (next: SearchArgs) => {
    setStatus("");
    setConfirm(undefined);
    setArgs(next);
  };
  const refresh = () => {
    setConfirm(undefined);
    void refetch().catch(() => undefined);
  };
  async function change(line: StockLine) {
    setConfirm(undefined);
    setStatus("");
    try {
      await mark({ variables: { orderId: line.orderId, lineId: line.lineId, reported: !line.reported } });
      setStatus(line.reported
        ? t("أُغلق البلاغ للقطعة الأصلية.", "Incident closed for the original item.")
        : t("أُوقف الشحن. يمكن للعميل مراجعة البدائل في تفاصيل الطلب.", "Shipping paused. Customers can review options in order details."));
    } catch {
      setStatus(t("تعذّر تحديث البلاغ. تحقّق من حالة الطلب.", "Could not update this incident. Check the order status."));
    }
    refresh();
  }

  return <section className={styles.panel} dir={arabic ? "rtl" : "ltr"} aria-busy={busy}>
    <header>
      <div>
        <h2>{t("استثناءات المخزون", "Stock exceptions")}</h2>
        <p>{t("أدخل رقم طلب مدفوع للإبلاغ عن نقص قبل الشحن.", "Enter a paid order ID to report a shortage before dispatch.")}</p>
      </div>
      <button type="button" disabled={busy} onClick={refresh}>
        <RefreshCw size={15} aria-hidden />{t("تحديث", "Refresh")}
      </button>
    </header>
    <form onSubmit={event => {
      event.preventDefault();
      show({ orderId: input.trim() });
    }}>
      <input required dir="ltr" value={input} onChange={event => setInput(event.target.value.trim())}
        pattern="[A-Fa-f0-9]{24}" maxLength={24} placeholder={t("رقم الطلب", "Order ID")}
        aria-label={t("رقم الطلب", "Order ID")} disabled={busy} />
      <button type="submit" disabled={busy}>
        <Search aria-hidden size={15} />{t("بحث", "Find order")}
      </button>
      {(args.orderId || args.before) && <button type="button" disabled={busy}
        onClick={() => { setInput(""); show({}); }}>{t("أحدث البلاغات", "Latest incidents")}</button>}
    </form>
    <div role="status">{loading ? t("جارٍ التحديث…", "Updating…") : status}</div>
    {error ? <p role="alert">{t("تعذّر تحميل الطلبات. أعد المحاولة.", "Could not load orders. Try again.")}</p>
      : !loading && !lines.length && <p>{args.orderId
        ? t("لم نعثر على طلب مؤهل لهذا الرقم.", "No eligible order found for this ID.")
        : t("لا توجد بلاغات مفتوحة هنا.", "No open incidents on this page.")}</p>}
    {!error && !loading && lines.map(line => <article key={line.lineId}>
      <div>
        <small><bdi>{line.orderId}</bdi></small>
        <h3>{variantName(line)} × {line.quantity}</h3>
        {line.reported && <>
          <span className={styles.flag}><AlertCircle size={16} aria-hidden />{t("الشحن متوقف", "Shipping on hold")}</span>
          {line.requestedProductId && <p><strong>{t("طلب العميل", "Customer preference")}</strong> · {line.requestedTitle}
            <br /><bdi>{line.requestedProductId}</bdi>
            {!line.alternatives.some(item => item.productId === line.requestedProductId) &&
              <span> · {t("أعد التحقق من توفره", "Recheck availability")}</span>}</p>}
          {line.alternatives.length
            ? <ul>{line.alternatives.map(option => <li key={option.productId}>{variantName(option)}</li>)}</ul>
            : <p>{t("لا توجد بدائل متوافقة حاليًا.", "No compatible options available right now.")}</p>}
        </>}
      </div>
      {confirm !== line.lineId
        ? <button type="button" disabled={busy} onClick={() => setConfirm(line.lineId)}>
          {line.reported ? t("توفرت القطعة الأصلية", "Original item available") : t("الإبلاغ عن نقص", "Report shortage")}
        </button>
        : <div className={styles.confirm}>
          <p>{line.reported
            ? t("سيُستأنف شحن القطعة الأصلية ويُمسح تفضيل البديل. أكّد بعد التنسيق مع العميل.", "Resume original fulfillment and clear the preference only after speaking with the customer.")
            : t("سيتوقف شحن الطلب وتظهر البدائل المتاحة للعميل.", "Shipping will pause and the customer will see available options.")}</p>
          <button type="button" disabled={busy} onClick={() => void change(line)}>{t("تأكيد", "Confirm")}</button>
          <button type="button" onClick={() => setConfirm(undefined)}>{t("إلغاء", "Cancel")}</button>
        </div>}
    </article>)}
    {!args.orderId && new Set(lines.map(line => line.orderId)).size === 8 &&
      <button type="button" disabled={busy} onClick={() => show({ before: lines.at(-1)?.orderId })}>{t("بلاغات أقدم", "Older incidents")}</button>}
  </section>;
}
