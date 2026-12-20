import type { CouponProps } from "./index";
import { useTranslation } from "@/app/i18n/client";
import { useAppSelector } from "@/Redux/Hooks";
import React from "react";

const GeneralFormBottom = ({ formData, setFormData, errors }: CouponProps) => {

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
    const { t } = useTranslation(i18LangStatus);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    const next = e.target instanceof HTMLInputElement && e.target.type === "checkbox" ? e.target.checked : value;
    setFormData((prevData) => ({
      ...prevData,
      [name]: next,
    }));
  };

  return (
    <>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">{t("coupon.addcoupon.free_shipping")}</label>
          </div>
          <div className="col-md-7">
            <label className="form-label d-block">
              <input
                className="form-check-input checkbox_animated"
                id="chk-ani2"
                type="checkbox"
                name="allowFreeShipping"
                checked={formData.allowFreeShipping}
                onChange={handleInputChange}
              />
              {errors?.allowFreeShipping && <div className="errorMsg">{errors?.allowFreeShipping}</div>}
              {t("coupon.addcoupon.allow_free_shipping")}
            </label>
          </div>
        </div>
      </div>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">{t("coupon.addcoupon.quantity")}</label>
          </div>
          <div className="col-md-7">
            <input
              className="form-control"
              type="number"
              name="quantity"
              value={formData.quantity}
              onChange={handleInputChange}
              required
            />
            {errors?.quantity && <div className="errorMsg">{errors?.quantity}</div>}
          </div>
        </div>
      </div>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">{t("coupon.addcoupon.discount_type")}</label>
          </div>
          <div className="col-md-7">
            <select
              className="form-select"
              name="discountType"
              value={formData.discountType}
              onChange={handleInputChange}
              required
            >
              <option value="">--Select--</option>
              <option value="percentage">Percentage</option>
              <option value="fixed">Fixed</option>
            </select>
            {errors?.discountType && <div className="errorMsg">{errors?.discountType}</div>}
          </div>
        </div>
      </div>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">{t("coupon.addcoupon.discount_value")}</label>
          </div>
          <div className="col-md-7">
            <input
              className="form-control"
              type="number"
              name="discountValue"
              value={formData.discountValue}
              onChange={handleInputChange}
              required
            />
            {errors?.discountValue && <div className="errorMsg">{errors?.discountValue}</div>}
          </div>
        </div>
      </div>
      <div className="mb-3">
        <div className="row">
          <div className="col-md-4 col-xl-3">
            <label className="form-label">{t("coupon.addcoupon.status")}</label>
          </div>
          <div className="col-md-7">
            <label className="form-label d-block">
              <input
                className="form-check-input checkbox_animated"
                id="chk-ani2"
                type="checkbox"
                name="statusActive"
                checked={formData.statusActive}
                onChange={handleInputChange}
              />
              {errors?.statusActive && <div className="errorMsg">{errors?.statusActive}</div>}
              {t("coupon.addcoupon.enable_the_coupon")}
            </label>
          </div>
        </div>
      </div>
    </>
  );
};

export default GeneralFormBottom;
