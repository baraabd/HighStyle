import type { CouponProps } from "./index";
import GeneralFormBottom from "./GeneralFormBottom";
import GeneFormTop from "./GeneralFormTop";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";

const GeneralCouponForm = ({ formData, setFormData, errors }: CouponProps) => {

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  return (
    <form className="needs-validation" noValidate>
      <h4>{t("coupon.addcoupon.general")}</h4>
      <div className="row">
        <div className="col-sm-12">
          <GeneFormTop formData={formData} setFormData={setFormData} errors={errors} />
          <GeneralFormBottom formData={formData} setFormData={setFormData} errors={errors} />
        </div>
      </div>
    </form>
  );
};

export default GeneralCouponForm;
