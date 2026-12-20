import { useExperience } from "../storefront/Experience";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation } from "@apollo/client/react";
import { REQUEST, SHIP, type Journey, type ReturnDetails } from "./operations";
import { secureLink } from "../storefront/commerce";
import { returnState, type Copy } from "./presentation";
import css from "./gulf.module.css";

type Props = { t: Copy; journey: Journey; refresh: () => Promise<unknown> };
const express = ["DHL", "FEDEX", "UPS"] as const;
const reasons = ["SIZE", "CHANGE", "DEFECT", "WRONG"] as const;

function useSubmission(journey: Journey, refresh: Props["refresh"]) {
  const { enabled, track } = useExperience();
  const submitted = useRef(false);
  const [state, setState] = useState<"idle" | "saving" | "failed" | "saved">("idle");
  async function send(save: () => Promise<unknown>) {
    if (submitted.current) return;
    // A throttled background tab may still show the form at the deadline.
    const current = returnState(journey, Date.now());
    if (typeof current === "string" || (journey.returnRequest && !current.dispatch)) {
      setState("failed");
      return;
    }
    submitted.current = true;
    setState("saving");
    try {
      await save();
    } catch {
      if (enabled) track("account_error");
      submitted.current = false;
      setState("failed");
      return;
    }
    if (enabled) track("return_complete");
    setState("saved");
    await refresh().catch(() => undefined);
  }
  return { send, state, pending: state === "saving" || state === "saved" };
}

export function RequestForm({ t, journey, refresh }: Props) {
  const { enabled, track } = useExperience();
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (step) {
      opened.current = true;
      heading.current?.focus();
    } else if (opened.current) opener.current?.focus();
  }, [step]);
  const [reason, setReason] = useState<typeof reasons[number]>("SIZE");
  const [invalid, setInvalid] = useState(false);
  const { send, pending, state } = useSubmission(journey, refresh);
  const supplierFault = reason === "WRONG" || reason === "DEFECT";
  const labels = {
    SIZE: t("Size or fit", "المقاس"), CHANGE: t("Changed my mind", "غيّرت رأيي"),
    DEFECT: t("Defective piece", "قطعة معيبة"), WRONG: t("Wrong piece received", "وصلت قطعة مختلفة"),
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const note = String(data.get("note") || "").trim();
    const evidence = data.getAll("photo").map(value => String(value).trim()).filter(Boolean);
    if (supplierFault && (!note || !evidence.length || evidence.some(url => !secureLink(url)))) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (step === 1) {
      setStep(2);
      return;
    }
    void send(() => request({ variables: { input: {
      orderId: journey.orderId, reason, quantity: Number(data.get("quantity")),
      unused: data.has("unused"), tags: data.has("tags"), packaging: data.has("packaging"), note, evidence,
    } } }));
  }
  const [request] = useMutation(REQUEST);
  if (!step) return <button ref={opener} className="hs-button hs-button-outline" onClick={() => {
    if (enabled) track("return_start");
    setStep(1);
  }}>
    {t("Request a return", "طلب إرجاع")}</button>;
  return <form className={css.stack} onSubmit={submit} method="post">
    <strong ref={heading} tabIndex={-1}>{step === 1 ? t("1 / 2 · Item and reason", "١ / ٢ · القطعة والسبب") : t("2 / 2 · Condition and costs", "٢ / ٢ · الحالة والتكاليف")}</strong>
    <div hidden={step !== 1}>
      <div className={css.fields}>
        <label>{t("Reason", "السبب")}
          <select value={reason} onChange={event => {
            const value = event.currentTarget.value;
            setReason(reasons.find(option => option === value) ?? "SIZE");
            setInvalid(false);
          }}>
            {reasons.map(option => <option key={option} value={option}>{labels[option]}</option>)}
          </select>
        </label>
        <label>{t("Quantity to return", "الكمية المراد إرجاعها")}
          <input type="number" name="quantity" required min={1} max={journey.quantity} defaultValue={journey.quantity} />
        </label>
        <label className={css.full}>{supplierFault ? t("Describe the issue", "اشرح المشكلة") : t("Details (optional)", "تفاصيل إضافية (اختياري)")}
          <textarea name="note" maxLength={1000} rows={3} required={supplierFault} />
        </label>
        {supplierFault && <div className={css.full}>
          <p>{t("Add 1–3 secure photo links showing the issue. Exclude personal information.", "أضف رابطًا إلى ثلاثة روابط آمنة لصور توضّح المشكلة دون بيانات شخصية.")}</p>
          {[1, 2, 3].map(index => <label key={index}>{t("Photo", "الصورة")} {index}
            <input type="url" name="photo" maxLength={2048} placeholder="https://" dir="ltr" required={index === 1} />
          </label>)}
        </div>}
      </div>
      {invalid && <p className={css.error} role="alert">{t("Describe the issue and use HTTPS photo links.", "اشرح المشكلة واستخدم روابط صور HTTPS.")}</p>}
    </div>
    {step === 2 && <>
      <p>{supplierFault
        ? t("For a confirmed fault or wrong piece, no return fee is deducted and original shipping is refunded proportionally.",
          "عند تأكيد العيب أو الخطأ لا تُخصم رسوم إرجاع ويُردّ نصيب القطعة من الشحن الأصلي.")
        : t("Original shipping is non-refundable. You pay for express return delivery and agree to the deductions before shipping.",
          "رسوم الشحن الأصلي غير مستردة. تتحمّل تكلفة الإرجاع السريع وتراجع أي خصم قبل الشحن.")}</p>
      <fieldset className={css.checks}>
        <legend>{t("Confirm the item’s condition", "أكّد حالة القطعة")}</legend>
        <label><input type="checkbox" required name="unused" />{t("Unused", "غير مستخدمة")}</label>
        <label><input type="checkbox" required name="tags" />{t("Original tags attached", "الملصقات الأصلية مثبّتة")}</label>
        <label><input type="checkbox" required name="packaging" />{t("In original packaging", "في التغليف الأصلي")}</label>
      </fieldset>
      <p>{t("Wait for prior authorization. Dispatch with DHL, FedEx or UPS within 14 days of delivery. Postal returns are refused.",
        "انتظر إذن الإرجاع ثم اشحن مع DHL أو FedEx أو UPS خلال ١٤ يومًا من التسليم. لا يُقبل البريد العادي.")}</p>
    </>}
    {state === "failed" && <p role="alert" className={css.error}>{t("Unable to submit. Refresh and check your eligibility.", "تعذّر إرسال الطلب. حدّث الصفحة وتحقّق من أهلية الإرجاع.")}</p>}
    {state === "saved" && <p role="status">{t("Request received.", "تم استلام طلبك.")}</p>}
    <div className={css.actions}>
      <button type="button" className="hs-text-button" disabled={pending} onClick={() => setStep(step - 1)}>
        {step === 1 ? t("Cancel", "إلغاء") : t("Back", "رجوع")}</button>
      <button type="submit" className="hs-button" disabled={pending}>
        {step === 1 ? t("Continue", "متابعة") : t("Submit for authorization", "طلب إذن الإرجاع")}</button>
    </div>
  </form>;
}

export function ShipForm({ t, journey, refresh }: Props) {
  const [ship] = useMutation(SHIP);
  const { send, pending, state } = useSubmission(journey, refresh);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const carrier = express.find(code => code === data.get("carrier"));
    if (!carrier) return;
    const trackingNumber = String(data.get("trackingNumber")).trim().toUpperCase();
    void send(() => ship({ variables: { input: { orderId: journey.orderId, carrier, trackingNumber } } }));
  }
  return <form className={css.stack} onSubmit={submit} method="post">
    <p>{t("Use authorized express delivery only. Ordinary post is refused. Put this customs note on your declaration.",
      "استخدم الشحن السريع المعتمد فقط. البريد العادي مرفوض. أدرج الملاحظة التالية في البيان الجمركي.")}</p>
    <blockquote dir="ltr" lang="en">Returned Goods - No Commercial Value / Defective or Unwanted Return</blockquote>
    <div className={css.fields}>
      <label>{t("Express carrier", "شركة الشحن السريع")}
        <select name="carrier">{express.map(code => <option key={code} value={code}>{code === "FEDEX" ? "FedEx" : code}</option>)}</select>
      </label>
      <label>{t("Active tracking number", "رقم التتبع الفعّال")}
        <input required name="trackingNumber" dir="ltr" pattern="(?=.*[0-9])[A-Za-z0-9]{8,35}" minLength={8} maxLength={35} />
      </label>
    </div>
    <label className={css.checks}><input required type="checkbox" />{t("I accept the stated refund and deductions.", "أوافق على مبلغ الاسترداد والخصومات الموضّحة.")}</label>
    {state === "failed" && <p role="alert" className={css.error}>{t("Check the carrier, tracking number and deadline.", "تحقّق من شركة الشحن ورقم التتبع والمهلة.")}</p>}
    {state === "saved" && <p role="status">{t("Tracking received.", "تم استلام رقم التتبع.")}</p>}
    <button className="hs-button" disabled={pending} type="submit">{t("Register my shipment", "تسجيل شحنة الإرجاع")}</button>
  </form>;
}

export function ReturnSummary({ details, money, t, dispatch }: {
  details: ReturnDetails; money: (minor: number) => string; t: Copy; dispatch: boolean;
}) {
  const { enabled, track } = useExperience();
  const label = dispatch && secureLink(details.labelUrl);
  const statuses: Record<string, string> = {
    REQUESTED: t("Awaiting authorization. Do not ship yet.", "بانتظار الإذن. لا تشحن الآن."),
    APPROVED: t("Return authorized", "تم إصدار إذن الإرجاع"),
    SHIPPED: t("Tracking submitted", "تم تقديم رقم التتبع"),
    VERIFIED: t("Shipment verified", "تم التحقق من الشحنة"),
    RECEIVED: t("Warehouse received the item", "استلم المستودع القطعة"),
    REJECTED: t("Return declined", "رُفض الإرجاع"),
    REFUND_PENDING: t("Refund in progress", "جارٍ ردّ المبلغ"),
    REFUNDED: t("Refund issued", "تم ردّ المبلغ"),
  };
  return <div className={css.stack}>
    <strong>{statuses[details.status] || t("Under review", "قيد المراجعة")} · {details.quantity}</strong>
    {details.reviewNote && <p dir="auto">{details.reviewNote}</p>}
    {details.rma && <p>RMA · <bdi>{details.rma}</bdi></p>}
    {dispatch && <address dir="auto">{details.address}</address>}
    {label && <a className="hs-text-button" href={label} target="_blank" rel="noopener noreferrer"
      onClick={() => { if (enabled) track("notice_action"); }}>
      {enabled ? t("Open return label to print ↗", "افتح بوليصة الإرجاع للطباعة ↗") : t("Return label", "بوليصة الإرجاع")}
    </a>}
    {details.trackingNumber && <bdi>{details.carrier} · {details.trackingNumber}</bdi>}
    {details.deductionMinor != null && <span>{t("Deductions", "الخصومات")} · <bdi>{money(details.deductionMinor)}</bdi></span>}
    {details.refundMinor != null && <strong>{t("Refund", "المبلغ المسترد")} · <bdi>{money(details.refundMinor)}</bdi></strong>}
  </div>;
}
