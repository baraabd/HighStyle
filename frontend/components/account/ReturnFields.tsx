import { reasons, needsEvidence, type Reason } from "./returnDetails";

type Copy = (english: string, arabic: string) => string;

type Props = {
  t: Copy;
  reason: Reason;
  setReason: (value: Reason) => void;
  quantity: number;
  onQuantity?: (value: number) => void;
  invalid: boolean;
  css: Record<string, string>;
};

export function reasonLabels(t: Copy) {
  return {
    SIZE: t("Size or fit", "المقاس"), CHANGE: t("Changed my mind", "غيّرت رأيي"),
    DEFECT: t("Defective piece", "قطعة معيبة"), WRONG: t("Wrong piece received", "وصلت قطعة مختلفة"),
  };
}

export default function ReturnFields({ reason, setReason, quantity, onQuantity, invalid, css, t }: Props) {
  const labels = reasonLabels(t);
  const proof = needsEvidence(reason);
  return <>
    <div className={css.fields}>
      <label>{t("Reason", "السبب")}
        <select value={reason} onChange={event => {
          const value = event.currentTarget.value;
          setReason(reasons.find(option => option === value) ?? "SIZE");
        }}>
          {reasons.map(option => <option key={option} value={option}>{labels[option]}</option>)}
        </select>
      </label>
      <label>{t("Quantity to return", "الكمية المراد إرجاعها")}
        <input type="number" name="quantity" required min={1} max={quantity} defaultValue={quantity}
          onChange={event => onQuantity?.(event.currentTarget.valueAsNumber)} />
      </label>
      <label className={css.full}>{proof ? t("Describe the issue", "اشرح المشكلة") : t("Details (optional)", "تفاصيل إضافية (اختياري)")}
        <textarea name="note" dir="auto" maxLength={1000} rows={3} required={proof} />
      </label>
      {proof && <div className={css.full}>
        <p>{t("Add 1–3 secure photo links showing the issue. Exclude personal information.", "أضف رابطًا إلى ثلاثة روابط آمنة لصور توضّح المشكلة دون بيانات شخصية.")}</p>
        {[1, 2, 3].map(index => <label key={index}>{t("Photo", "الصورة")} {index}
          <input type="url" name="photo" maxLength={2048} placeholder="https://" dir="ltr" required={index === 1} />
        </label>)}
      </div>}
    </div>
    {invalid && <p className={css.error} role="alert">{t("Check the quantity, describe any issue and use HTTPS photo links.", "راجع الكمية واشرح أي مشكلة واستخدم روابط صور HTTPS.")}</p>}
  </>;
}
