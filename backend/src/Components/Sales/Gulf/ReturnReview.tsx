import { useEffect, useState, type FormEvent } from "react";
import { reviewActions } from "./actions";
import { label, money, time, type Translate } from "./format";
import type { Decision, Execute, Journey, ReturnRequest } from "./operations";
import styles from "./gulf.module.css";

type ReturnProps = {
  order: Journey;
  request: ReturnRequest;
  t: Translate;
  locale: string;
  execute: Execute;
};

function field(data: FormData, key: string) {
  return String(data.get(key) || "").trim();
}

function Approval({ order, request, t, execute }: ReturnProps) {
  const chargeable = ["CHANGE", "SIZE"].includes(request.reason);
  const [deduct, setDeduct] = useState(false);
  function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reviewActions(order, request, Date.now()).approve) return;
    const data = new FormData(event.currentTarget);
    const deductionMinor = chargeable && deduct ? Math.round(Number(field(data, "cost")) * order.scale) : 0;
    void execute("reviewGulfReturn", { input: {
      orderId: order.orderId, action: "APPROVE",
      rma: field(data, "rma"), address: field(data, "address"), deductionMinor,
      labelUrl: field(data, "labelUrl") || undefined, note: field(data, "note") || undefined,
    } });
  }
  return <form onSubmit={approve} className={styles.form}>
    <p>{t("سجّل الإرجاع أولًا في بوابة المورّد ثم انقل الإذن وعنوان المستودع بدقة.", "Register the return in the supplier portal first, then enter the authorization and exact warehouse address.")}</p>
    <label>{t("رقم الإذن (RMA)", "Return authorization (RMA)")}
      <input name="rma" required maxLength={120} dir="ltr" />
    </label>
    <label>{t("عنوان المستودع الأوروبي", "European warehouse address")}
      <textarea name="address" dir="auto" required maxLength={1000} rows={3} />
    </label>
    {chargeable ? <>
      <p>{t("لا تُعاد تكلفة التوصيل الأصلية. يمكن خصم تكلفة بوليصة الإرجاع المدفوعة مسبقًا بموافقة العميل.", "Original shipping is excluded. Deduct a prepaid return label only with customer consent.")}</p>
      <label className={styles.check}>
        <input type="checkbox" checked={deduct} onChange={event => setDeduct(event.target.checked)} />
        {t("وافق العميل على خصم تكلفة البوليصة", "Customer agreed to the label deduction")}
      </label>
      {deduct && <label>{t("تكلفة البوليصة", "Return label cost")} · {order.currency.toUpperCase()}
        <small>{t("دقة الخصم المسموح بها ٠٫٠١ من عملة الطلب.", "Deductions must be in increments of 0.01.")}</small>
        <input required name="cost" type="number" step="0.01" min="0.01" max={order.amountMinor / order.scale} dir="ltr" />
      </label>}
    </> : <p>{t("يتحمل المورّد أو المتجر تكاليف الشحن.", "The supplier or store covers shipping costs.")}</p>}
    <label>{t("رابط بوليصة الإرجاع", "Return label URL")} {deduct ? "*" : ""}
      <input type="url" pattern="https://.+" name="labelUrl" dir="ltr" required={deduct} maxLength={2048} placeholder="https://" />
    </label>
    <label>{t("تعليمات العميل وتفاصيل الاتفاق", "Customer instructions and agreed terms")} {deduct ? "*" : ""}
      <textarea name="note" dir="auto" required={deduct} maxLength={1000} rows={2} />
    </label>
    <button className={styles.primary}>{t("اعتماد الإذن", "Approve return")}</button>
  </form>;
}

type ConfirmAction = Exclude<Decision["action"], "APPROVE" | "REJECT">;

export default function ReturnReview(props: ReturnProps) {
  const { order, request, execute, t, locale } = props;
  const { status, reason, quantity, evidence, refundMinor, deductionMinor, deadline } = request;
  const [, refreshClock] = useState(0);
  useEffect(() => {
    if (status !== "REQUESTED") return;
    const remaining = Date.parse(deadline) - Date.now();
    if (!(remaining > 0)) return;
    const timer = window.setTimeout(() => refreshClock(Date.now()), remaining + 1);
    return () => window.clearTimeout(timer);
  }, [status, deadline]);
  const actions = reviewActions(order, request, Date.now());
  function confirm(action: ConfirmAction, heading: string, instruction: string) {
    return <form className={styles.form} onSubmit={event => {
      event.preventDefault();
      void execute("reviewGulfReturn", { input: { orderId: order.orderId, action } });
    }}>
      <label className={styles.check}><input type="checkbox" required />{instruction}</label>
      <button className={styles.primary}>{heading}</button>
    </form>;
  }

  return <section className={styles.section}>
    <h3>{t("طلب الإرجاع", "Return request")} · {label(status, t)}</h3>
    <dl className={styles.facts}>
      <div><dt>{t("السبب والعدد", "Reason and units")}</dt><dd>{label(reason, t)} × {quantity}</dd></div>
      <div><dt>{t("الموعد النهائي للشحن", "Ship by")}</dt><dd>{time(deadline, locale)}</dd></div>
      {request.rma && <div><dt>RMA</dt><dd><bdi>{request.rma}</bdi></dd></div>}
      {request.trackingNumber && <div><dt>{request.carrier}</dt><dd><bdi>{request.trackingNumber}</bdi></dd></div>}
      {deductionMinor != null && <div><dt>{t("تكلفة البوليصة", "Label cost")}</dt><dd>{money(order, deductionMinor, locale)}</dd></div>}
      {refundMinor != null && <div><dt>{t("قيمة الاسترداد", "Refund amount")}</dt><dd>{money(order, refundMinor, locale)}</dd></div>}
      {request.refundId && <div><dt>{t("مرجع الاسترداد", "Refund reference")}</dt><dd><bdi>{request.refundId}</bdi></dd></div>}
    </dl>
    {request.note && <p>{t("العميل", "Customer")} · <bdi>{request.note}</bdi></p>}
    {request.reviewNote && <p>{t("المراجعة", "Review")} · <bdi>{request.reviewNote}</bdi></p>}
    {request.address && <p>{t("المستودع", "Warehouse")} · <bdi>{request.address}</bdi></p>}
    {Boolean(evidence?.length) && <details>
      <summary>{t("روابط الصور المقدمة من العميل", "Photo links supplied by customer")} ({evidence?.length})</summary>
      {evidence?.map((link, index) => <p dir="ltr" key={index}>{link}</p>)}
    </details>}
    {status === "REQUESTED" && (actions.expired ? <p className={styles.warning}>{t("انتهت مهلة الشحن.", "The shipping deadline has passed.")}</p>
      : actions.approve && <Approval {...props} />)}
    {status === "APPROVED" && <p>{t("بانتظار رقم تتبع الشحنة من العميل.", "Awaiting return tracking from the customer.")}</p>}
    {actions.verify && confirm("VERIFY", t("تأكيد التتبع", "Verify tracking"),
      t("تحققت من الناقل أن التتبع نشط والشحن تم قبل الموعد النهائي.", "I verified active tracking and timely dispatch with the carrier."))}
    {actions.receive && confirm("RECEIVE", t("تسجيل الاستلام", "Record receipt"),
      t("أكد المستودع الأوروبي استلام الشحنة.", "The European warehouse confirmed receipt."))}
    {actions.inspect && confirm("INSPECT",
      t("اعتماد الفحص وبدء الاسترداد", "Accept inspection and issue refund"),
      t("اجتاز المرتجع فحص المستودع وأوافق على رد المبلغ الموضح.", "The warehouse accepted this return and I authorize the displayed refund."))}
    {actions.confirm && <>
      <p>{t("طابق العملية لدى مزوّد الدفع قبل أي محاولة إضافية.", "Check the payment provider before retrying.")}</p>
      <button type="button" onClick={() => void execute("reviewGulfReturn", { input: { orderId: order.orderId, action: "CONFIRM" } })}>
        {t("التحقق من الاسترداد", "Check refund status")}
      </button>
      {actions.retry && confirm("RETRY", t("إعادة محاولة الاسترداد", "Retry refund"),
        t("تحققت من عدم تنفيذ الاسترداد بعد.", "I verified that the refund has not yet been issued."))}
    </>}
    {actions.reject &&
      <details>
        <summary>{t("رفض الإرجاع", "Reject return")}</summary>
        <form className={styles.form} onSubmit={event => {
          event.preventDefault();
          const note = field(new FormData(event.currentTarget), "reason");
          void execute("reviewGulfReturn", { input: { orderId: order.orderId, action: "REJECT", note } });
        }}>
          <label>{t("السبب الموجّه للعميل", "Reason shown to customer")}
            <textarea name="reason" required maxLength={1000} dir="auto" />
          </label>
          <button>{t("تأكيد الرفض", "Confirm rejection")}</button>
        </form>
      </details>}
  </section>;
}
