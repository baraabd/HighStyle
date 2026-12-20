import type { PhysicalProps } from "./index";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
const TotalProducts: React.FC<PhysicalProps> = ({ formData, setFormData, errors }) => {
  const quantity = Number(formData.product_stockquantity) || 0;
  const { i18LangStatus } = useAppSelector(store => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);
  const setQuantity = (value: number) => setFormData(previous => ({ ...previous, product_stockquantity: value }));
  return <div className="mb-3"><div className="row">
    <div className="col-sm-4 col-xl-3"><label className="form-label fw-bold mb-0">{t("physical.addProduct.stockQuantity")} :</label></div>
    <fieldset className="qty-box ms-0"><div className="input-group bootstrap-touchspin">
      <div className="input-group-prepend"><button className="btn btn-primary btn-square bootstrap-touchspin-down" type="button" disabled={quantity <= 0} onClick={() => setQuantity(Math.max(0, quantity - 1))}><i className="fa fa-minus" /></button></div>
      <div className="input-group-prepend"><span className="input-group-text bootstrap-touchspin-prefix" /></div>
      <input className="form-control touchspin" name="product_stockquantity" aria-label="Stock quantity" type="number" min={0} step={1} value={quantity} onChange={event => setQuantity(Number(event.target.value))} />
      <div className="input-group-append"><span className="input-group-text bootstrap-touchspin-postfix" /></div>
      <div className="input-group-append ms-0"><button className="btn btn-primary btn-square bootstrap-touchspin-up" type="button" onClick={() => setQuantity(quantity + 1)}><i className="fa fa-plus" /></button></div>
    </div></fieldset>
    {errors?.product_stockquantity && <div className="errorMsg">{errors.product_stockquantity}</div>}
  </div></div>;
};
export default TotalProducts;
