import type { CouponProps } from "./index";
import { ChangeEvent } from "react";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";

const UsageForm = ({ formData, setFormData, errors }: CouponProps) => {

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  return (
    <form className="needs-validation" noValidate>
      <h4>{t("coupon.addcoupon.usage_limits")}</h4>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">{t("coupon.addcoupon.per_limit")}</label>
          </div>
          <div className="col-md-7">
            <input
              className="form-control"
              id="validationCustom6"
              type="number"
              name="usageLimit"
              value={formData.usageLimit}
              onChange={handleInputChange}
            />
            {errors?.usageLimit && <div className="errorMsg">{errors?.usageLimit}</div>}
          </div>
        </div>
      </div>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">{t("coupon.addcoupon.per_customer")}</label>
          </div>
          <div className="col-md-7">
            <input
              className="form-control"
              id="validationCustom7"
              type="number"
              name="perCustomerLimit"
              value={formData.perCustomerLimit}
              onChange={handleInputChange}
            />
            {errors?.perCustomerLimit && <div className="errorMsg">{errors?.perCustomerLimit}</div>}
          </div>
        </div>
      </div>
    </form>
  );
};

export default UsageForm;
