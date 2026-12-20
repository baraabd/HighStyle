import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import { textField } from "@/utils/validation";
import type { PhysicalProps } from "./index";

export default function SearchAttributes({ formData, setFormData, errors }: PhysicalProps) {
  const language = useAppSelector(store => store.LangReducer.i18LangStatus);
  const { t } = useTranslation(language);
  const change = textField(setFormData);
  const invalidDays = Boolean(errors.deliveryDays);
  return <>
    <div className="row mb-3">
      <label className="col-sm-4 col-xl-3 form-label fw-bold" htmlFor="deliveryDays">{t("physical.addProduct.deliveryDays")}</label>
      <div className="col-sm-7 col-xl-8">
        <input id="deliveryDays" name="deliveryDays" className="form-control" inputMode="numeric"
          value={formData.deliveryDays} onChange={change("deliveryDays")} placeholder={t("physical.addProduct.unspecified")}
          aria-invalid={invalidDays} aria-describedby={invalidDays ? "delivery-hint delivery-error" : "delivery-hint"} />
        <small id="delivery-hint" className="form-text">{t("physical.addProduct.deliveryHint")}</small>
        {invalidDays && <div role="alert" id="delivery-error" className="errorMsg">{t("physical.addProduct.deliveryRange")}</div>}
      </div>
    </div>
    <div className="row mb-3">
      <label className="col-sm-4 col-xl-3 form-label fw-bold" htmlFor="rainproof">{t("physical.addProduct.rainproof")}</label>
      <div className="col-sm-7 col-xl-8">
        <select id="rainproof" name="rainproof" className="form-select" value={formData.rainproof} onChange={change("rainproof")}>
          <option value="">{t("physical.addProduct.unspecified")}</option>
          <option value="true">{t("physical.addProduct.yes")}</option>
          <option value="false">{t("physical.addProduct.no")}</option>
        </select>
      </div>
    </div>
  </>;
}
