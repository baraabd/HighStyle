import { Button, Col, FormGroup, Input, InputGroup, InputGroupText, Label, Row } from "reactstrap";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
interface FormData { product_stockquantity: number; }
interface TotalProductsProps {
  formData: FormData;
  setFormData: React.Dispatch<React.SetStateAction<FormData>>;
  errors: any;
}
const TotalProducts: React.FC<TotalProductsProps> = ({ formData, setFormData, errors }) => {
  const quantity = Number(formData.product_stockquantity) || 0;
  const { i18LangStatus } = useAppSelector(store => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);
  const setQuantity = (value: number) => setFormData(previous => ({ ...previous, product_stockquantity: value }));
  return <FormGroup className="mb-3"><Row>
    <Col xl="3" sm="4"><Label className="fw-bold mb-0">{t("physical.addProduct.stockQuantity")} :</Label></Col>
    <fieldset className="qty-box ms-0"><InputGroup className="bootstrap-touchspin">
      <div className="input-group-prepend"><Button type="button" color="primary" className="btn-square bootstrap-touchspin-down" disabled={quantity <= 0} onClick={() => setQuantity(Math.max(0, quantity - 1))}><i className="fa fa-minus" /></Button></div>
      <div className="input-group-prepend"><InputGroupText className="bootstrap-touchspin-prefix" /></div>
      <Input className="touchspin" name="product_stockquantity" aria-label="Stock quantity" type="number" min={0} step={1} value={quantity} onChange={event => setQuantity(Number(event.target.value))} />
      <div className="input-group-append"><InputGroupText className="bootstrap-touchspin-postfix" /></div>
      <div className="input-group-append ms-0"><Button type="button" color="primary" className="btn-square bootstrap-touchspin-up" onClick={() => setQuantity(quantity + 1)}><i className="fa fa-plus" /></Button></div>
    </InputGroup></fieldset>
    {errors?.product_stockquantity && <div className="errorMsg">{errors.product_stockquantity}</div>}
  </Row></FormGroup>;
};
export default TotalProducts;
