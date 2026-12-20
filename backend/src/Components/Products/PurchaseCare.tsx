import { splitValues, toggleConsumable, type CareDraft, type FormFields } from "@/utils/validation";

export function ConsumableControl({ tags, onChange, ar }: {
  tags: string; onChange: (value: string) => void; ar: boolean;
}) {
  return <label className="d-flex gap-2 align-items-start mb-3">
    <input type="checkbox" className="form-check-input flex-shrink-0" checked={splitValues(tags).includes("consumable")}
      onChange={event => onChange(toggleConsumable(tags, event.currentTarget.checked))} />
    <span>{ar ? "منتج استهلاكي محلي" : "Local consumable"}
      <small className="d-block">{ar ? "يتيح إعادة الطلب وجدولته بعد التسليم." : "Enables reordering and repeat schedules after delivery."}</small>
    </span>
  </label>;
}

export default function PurchaseCare<T extends CareDraft>({ formData, setFormData, errors, ar }: FormFields<T> & { ar: boolean }) {
  return <fieldset className="border rounded p-3 mb-3 mt-3">
    <legend className="fs-6 fw-semibold">{ar ? "محفظة المشتري" : "Customer wallet"}</legend>
    <p>{ar ? "اختياري. تُحفظ البيانات مع المشتريات الجديدة." : "Optional. Details are saved with new purchases."}</p>
    <label className="form-label d-block">{ar ? "الضمان بالأشهر" : "Warranty in months"}
      <input className="form-control mt-1" type="number" min={1} max={600} step={1} value={formData.warrantyMonths}
        aria-invalid={Boolean(errors.warrantyMonths)}
        onChange={event => { const warrantyMonths = event.currentTarget.value; setFormData(prev => ({ ...prev, warrantyMonths })); }} />
    </label>
    {errors.warrantyMonths && <p role="alert" className="errorMsg">{ar ? "أدخل عددًا صحيحًا من 1 إلى 600." : errors.warrantyMonths}</p>}
    <label className="form-label d-block mt-3">{ar ? "كتيّب الاستخدام" : "Instruction manual"}
      <textarea className="form-control mt-1" rows={5} value={formData.manualText} dir="auto" maxLength={20000}
        aria-invalid={Boolean(errors.manualText)}
        onChange={event => { const manualText = event.currentTarget.value; setFormData(prev => ({ ...prev, manualText })); }} />
      <small>{ar ? "نص عادي" : "Plain text"} · <bdi>{formData.manualText.length} / 20000</bdi></small>
    </label>
    {errors.manualText && <p role="alert" className="errorMsg">{ar ? "الحد الأقصى ٢٠ ألف حرف." : errors.manualText}</p>}
  </fieldset>;
}
