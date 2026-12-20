import type { CouponProps } from "./index";
import { useTranslation } from "@/app/i18n/client";
import { useAppSelector } from "@/Redux/Hooks";

const GeneFormTop = ({ formData, setFormData, errors }: CouponProps) => {

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { id, value } = e.target;
    setFormData({ ...formData, [id]: value });
  };

  return (
    <>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">* {t("coupon.addcoupon.name")}</label>
          </div>
          <div className="col-md-7">
            <input
              className="form-control"
              id="name"
              type="text"
              required
              value={formData.name}
              onChange={handleInputChange}
            />
            {errors?.name && <div className="errorMsg">{errors?.name}</div>}
          </div>
        </div>
      </div>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">* {t("coupon.addcoupon.code")}</label>
          </div>
          <div className="col-md-7">
            <input
              className="form-control"
              id="code"
              type="text"
              required
              value={formData.code}
              onChange={handleInputChange}
            />
            {errors?.code && <div className="errorMsg">{errors?.code}</div>}
            <div className="valid-feedback">
              Please Provide a Valid Coupon Code.
            </div>
          </div>
        </div>
      </div>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">{t("coupon.addcoupon.start_date")}</label>
          </div>
          <div className="col-md-7">
            <input
              className="form-control"
              id="startDate"
              type="date"
              name="startDate"
              value={formData.startDate}
              onChange={handleInputChange}
              required
            />
            {errors?.startDate && <div className="errorMsg">{errors?.startDate}</div>}
          </div>
        </div>
      </div>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">{t("coupon.addcoupon.end_date")}</label>
          </div>
          <div className="col-md-7">
            <input
              className="form-control"
              id="endDate"
              type="date"
              name="endDate"
              value={formData.endDate}
              onChange={handleInputChange}
              required
            />
            {errors?.endDate && <div className="errorMsg">{errors?.endDate}</div>}
          </div>
        </div>
      </div>
    </>
  );
};

export default GeneFormTop;
