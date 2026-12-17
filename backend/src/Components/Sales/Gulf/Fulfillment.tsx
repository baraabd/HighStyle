import { useState, type FormEvent } from "react";
import { shippingActions } from "./actions";
import { label, time, type Translate } from "./format";
import type { Execute, Journey } from "./operations";
import styles from "./gulf.module.css";

type Props = { order: Journey; execute: Execute; t: Translate; locale: string };

function LabelForm({ order, t, execute }: Props) {
  const [reading, setReading] = useState(false);
  const [error, setError] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get("file");
    const trackingNumber = String(data.get("tracking") || "").trim().toUpperCase();
    if (!(file instanceof File) || file.type !== "application/pdf" || !file.size || file.size > 650000) {
      setError(true);
      return;
    }
    setReading(true);
    setError(false);
    try {
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reader.onabort = reject;
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.readAsDataURL(file);
      });
      if (!pdfBase64.startsWith("JVBERi0")) throw new Error("PDF");
      await execute("uploadGulfLabel", { orderId: order.orderId, carrier: order.carrier, trackingNumber, pdfBase64 });
    } catch {
      setError(true);
    } finally {
      setReading(false);
    }
  }
  return <details>
    <summary>{t("بوليصة مخصصة", "Custom label")} · {order.carrier}</summary>
    {["REVIEW", "SENDING"].includes(order.labelStatus || "") && <p className={styles.warning}>
      {t("طابق البوليصة الحالية بإعادة اختيار الملف ورقم التتبع نفسيهما.", "Reconcile the existing label using the same PDF and tracking number.")}
    </p>}
    <form className={styles.form} onSubmit={submit}>
      <label>{t("رقم التتبع", "Tracking number")}
        <input required name="tracking" dir="ltr" pattern="[A-Za-z0-9\-]{5,48}" maxLength={48} />
      </label>
      <label>{t("ملف للمستودع المحدد", "PDF for the assigned warehouse")} · PDF ≤ 650 KB
        <input required name="file" type="file" accept="application/pdf" />
      </label>
      {error && <p role="alert">{t("اختر ملف PDF صالحًا حتى 650 كيلوبايت.", "Select a valid PDF up to 650 KB.")}</p>}
      <button disabled={reading}>{t("إرسال البوليصة", "Submit label")}</button>
    </form>
  </details>;
}

export default function Fulfillment(props: Props) {
  const { order, t, locale, execute } = props;
  const { orderId, carrier, shipments, dispatchError, trackingError } = order;
  const actions = shippingActions(order);
  return <section className={styles.section}>
    <h3>{t("التنفيذ والشحن", "Fulfillment and shipping")}</h3>
    <dl className={styles.facts}>
      <div><dt>{t("الإرسال", "Dispatch")}</dt><dd>{label(order.dispatchStatus, t)} · {order.dispatchAttempts ?? 0}</dd></div>
      <div><dt>{t("رقم الطلب لدى المورّد", "Supplier order")}</dt><dd><bdi>{order.externalOrderId || "—"}</bdi></dd></div>
      <div><dt>{t("حالة المورّد", "Supplier status")}</dt><dd><bdi>{order.supplierStatus || "—"}</bdi></dd></div>
      <div><dt>{t("الناقل والبوليصة", "Carrier and label")}</dt><dd>{carrier} · {label(order.labelStatus, t)}</dd></div>
      {order.hsCode && <div><dt>{t("الرمز الجمركي", "HS code")}</dt><dd>{order.hsCode}</dd></div>}
      {order.invoice && <div><dt>{t("الفاتورة", "Invoice")}</dt><dd><bdi>{order.invoice}</bdi></dd></div>}
    </dl>
    {!order.canDispatch && !order.externalOrderId && order.paymentStatus === "CAPTURED" &&
      <p>{t("الإرسال للمورّد غير مفعّل لهذا الطلب.", "Supplier dispatch is unavailable for this order.")}</p>}
    {order.externalOrderId && order.orderStatus === "PENDING" && <p>{t("تحقق من تسوية مستحقات المورّد في بوابته. دفع العميل منفصل عن ذلك.", "Check supplier payment in the portal. The customer payment is separate.")}</p>}
    {(dispatchError || trackingError) && <p className={styles.warning}>
      {t("تحتاج العملية إلى مراجعة", "Review needed")} · <bdi>{[dispatchError, trackingError].filter(Boolean).join(" / ")}</bdi>
    </p>}
    {Boolean(order.dispatchLog?.length) && <details>
      <summary>{t("سجل الإرسال", "Dispatch history")}</summary>
      <ol className={styles.runs}>
        {order.dispatchLog?.map((entry, index) => <li key={index}><bdi>{entry}</bdi></li>)}
      </ol>
    </details>}
    {actions.reconcile && <form className={styles.form} onSubmit={event => {
      event.preventDefault();
      const externalOrderId = Number(new FormData(event.currentTarget).get("supplierId"));
      void execute("reconcileGulfDispatch", { orderId, externalOrderId });
    }}>
      <p>{t("قد يكون الطلب قد وصل إلى المورّد. طابق العنوان والمنتج والكمية قبل ربطه.", "The supplier may already have the order. Match its address, product and quantity before linking.")}</p>
      <label>{t("الرقم المؤكد لدى المورّد", "Verified supplier order ID")}
        <input required name="supplierId" type="number" min={1} max={2147483647} step={1} dir="ltr" />
      </label>
      <button>{t("مطابقة الطلب الموجود", "Link existing order")}</button>
    </form>}
    {shipments.map(parcel => <div key={parcel.carrier + parcel.trackingNumber} className={styles.parcel}>
      <strong>{label(parcel.status, t)}</strong> · {time(parcel.updatedAt, locale)}
      <p><bdi>{parcel.carrier} / {parcel.trackingNumber}</bdi></p>
      {parcel.trackingUrl?.startsWith("https://") && <a target="_blank" rel="noopener noreferrer" href={parcel.trackingUrl}>
        {t("تتبّع لدى الناقل", "Track with carrier")} <bdi>{parcel.trackingNumber}</bdi> <span aria-hidden>↗</span>
      </a>}
    </div>)}
    <div className={styles.actions}>
      {actions.retry && <button type="button" onClick={() => void execute("retryGulfDispatch", { orderId })}>
        {order.externalOrderId ? t("إعادة تثبيت طريقة الشحن", "Retry shipping selection") : t("إرسال إلى المورّد", "Dispatch to supplier")}
      </button>}
      {actions.poll && <button type="button" onClick={() => void execute("pollGulfTracking", { orderId })}>
        {t("تحديث التتبع", "Refresh tracking")}
      </button>}
    </div>
    {actions.label && <LabelForm {...props} />}
  </section>;
}
