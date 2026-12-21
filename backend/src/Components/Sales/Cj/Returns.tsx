import { useState } from "react";
import { useQuery } from "@apollo/client/react";
import ActionDialog from "@/CommonComponents/ActionDialog";
import { orderMoney } from "@/utils/orderMoney";
import { label, time } from "../Gulf/format";
import { RETURNS, type CjReturn, type Decision, type Panel } from "./operations";
import styles from "./cj.module.css";

type Review = { item: CjReturn; action: Decision };

function ReviewDialog({ item, action, locale, t, execute, close }: Panel & Review & { close: () => void }) {
  const [missing, setMissing] = useState(false);
  const approve = action === "APPROVE";
  return <ActionDialog title={approve ? t("اعتماد استرداد تجريبي", "Approve test refund") : t("رفض الإرجاع", "Reject return")}
    cancel={t("إلغاء", "Cancel")} confirm={approve ? t("تأكيد الاسترداد", "Confirm refund") : t("تأكيد الرفض", "Confirm rejection")}
    destructive={!approve} onDismiss={close} onConfirm={async form => {
      const note = String(form.get("note") ?? "").trim();
      if (!approve && !note) { setMissing(true); return; }
      await execute("review", { input: { returnId: item.id, action, note: note || undefined } });
      close();
    }}>
    <p><bdi>{item.title}</bdi> × {item.quantity} · <bdi>{orderMoney({ finalTotal: item.refundMinor / 100 }, locale)}</bdi></p>
    {approve && <p>{t("يعيد Stripe المبلغ التجريبي للعميل. راجع مطالبة المورّد يدويًا في CJ.", "Stripe will process the test refund. Handle the supplier claim separately in CJ.")}</p>}
    <label className={styles.note}>{approve ? t("ملاحظة للعميل (اختياري)", "Note for customer (optional)") : t("سبب الرفض للعميل", "Reason for the customer")}
      <textarea name="note" dir="auto" rows={3} maxLength={1000} required={!approve} aria-invalid={missing} onChange={() => setMissing(false)} />
    </label>
    {missing && <p role="alert" className={styles.alert}>{t("أدخل سبب الرفض.", "Enter a reason for rejection.")}</p>}
  </ActionDialog>;
}

export default function Returns(panel: Panel) {
  const { t, locale } = panel;
  const [page, setPage] = useState(1);
  const [review, setReview] = useState<Review | null>(null);
  const limit = 8;
  const { data, error, loading, refetch } = useQuery(RETURNS, { variables: { page, limit }, fetchPolicy: "no-cache" });
  const list = data?.cjReturns ?? [];
  const reload = () => { void refetch().catch(() => undefined); };
  return <section className={styles.panel}>
    <div className={styles.spread}>
      <h2>{t("طلبات الإرجاع", "Return requests")}</h2>
      <button type="button" onClick={reload} disabled={loading}>{t("تحديث المرتجعات", "Refresh returns")}</button>
    </div>
    {error ? <p role="alert" className={styles.alert}>{t("تعذّر تحميل طلبات الإرجاع.", "Could not load return requests.")}</p> :
      loading ? <p role="status">{t("تحميل المرتجعات…", "Loading returns…")}</p> :
      !list.length ? <p>{t("لا توجد مرتجعات في هذه الصفحة.", "No returns on this page.")}</p> :
      list.map(item => <article className={styles.entry} key={item.id}>
        <div className={styles.spread}>
          <h3><bdi>{item.title}</bdi> × {item.quantity}</h3>
          <span className={styles.tag}>{label(item.status, t)}</span>
        </div>
        <p><bdi>#{item.orderId}</bdi> · {t("البند", "Line")} {item.lineIndex + 1} · {time(item.createdAt, locale)}</p>
        <p>{label(item.reason, t)} · <bdi>{orderMoney({ finalTotal: item.refundMinor / 100 }, locale)}</bdi></p>
        {item.note && <p>{t("العميل", "Customer")} · <bdi>{item.note}</bdi></p>}
        {item.reviewNote && <p>{t("المراجعة", "Review")} · <bdi>{item.reviewNote}</bdi></p>}
        {item.evidence.length > 0 && <details>
          <summary>{t("روابط من العميل", "Customer-supplied links")} ({item.evidence.length})</summary>
          {item.evidence.map((link, index) => <p key={index} dir="ltr">{link}</p>)}
        </details>}
        {item.supplierReview && <p className={styles.notice}>{t("تابع مطالبة المورّد يدويًا مع CJ.", "Follow up with CJ manually about the supplier claim.")}</p>}
        {item.status === "REQUESTED" && <div className={styles.actions}>
          <button type="button" className={styles.primary} aria-haspopup="dialog" onClick={() => setReview({ item, action: "APPROVE" })}>
            {t("مراجعة الاسترداد", "Review refund")}
          </button>
          <button type="button" aria-haspopup="dialog" onClick={() => setReview({ item, action: "REJECT" })}>{t("رفض الإرجاع", "Reject return")}</button>
        </div>}
      </article>)}
    {(page > 1 || list.length === limit) && <nav className={styles.actions} aria-label={t("صفحات الإرجاع", "Return pages")}>
      <button type="button" disabled={loading || page === 1} onClick={() => setPage(page - 1)}>{t("السابق", "Previous")}</button>
      {page}
      <button type="button" disabled={loading || list.length < limit} onClick={() => setPage(page + 1)}>{t("التالي", "Next")}</button>
    </nav>}
    {review && <ReviewDialog {...panel} {...review} close={() => { setReview(null); reload(); }} />}
  </section>;
}
