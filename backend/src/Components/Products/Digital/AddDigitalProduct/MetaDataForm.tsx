import { textField } from "@/utils/validation";
import type { DigitalProps } from "./index";
import { useTranslation } from "@/app/i18n/client";
import CommonCardHeader from "@/CommonComponents/CommonCardHeader";
import { useAppSelector } from "@/Redux/Hooks";

const MetaDataForm = ({ formData, setFormData, errors }: DigitalProps) => {
  const change = textField(setFormData);

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  return (
    <div className="card">
      <CommonCardHeader title="Meta Data" />
      <div className="card-body">
        <div className="digital-add needs-validation">
          <div className="mb-3">
            <label className="col-form-label pt-0">{t('digital.add_product.Meta Title')}</label>
            <input
              className="form-control"
              id="metaTitle"
              type="text"
              value={formData.metaTitle}
              onChange={change("metaTitle")}
              required
            />
            {errors?.metaTitle && <div className="errorMsg">{errors?.metaTitle}</div>}
          </div>
          <div className="mb-3">
            <label className="col-form-label">{t('digital.add_product.Meta Description')} </label>
            <textarea
              id="metaDescription"
              rows={4}
              cols={12}
              value={formData.metaDescription}
              onChange={change("metaDescription")}
            ></textarea>
            {errors?.metaDescription && <div className="errorMsg">{errors?.metaDescription}</div>}
          </div>
        </div>
      </div>
    </div>
  );
};

export default MetaDataForm;
