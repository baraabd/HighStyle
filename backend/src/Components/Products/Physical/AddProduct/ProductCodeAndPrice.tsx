import { textField } from "@/utils/validation";
import type { PhysicalProps } from "./index";
import { useCategoryOptions } from "@/Components/Products/CategoryOptions";
import { Col, Form, FormGroup, Input, Label, Row } from "reactstrap";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";

const ProductCodeAndPrice: React.FC<PhysicalProps> = ({ formData, setFormData, errors }) => {
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);
  const change = textField(setFormData);
  const { categories, subcategories } = useCategoryOptions("Physical", formData.product_category);


  return (
    <Form className="form-label-center">
      <FormGroup className="mb-3">
        <Row>
          <Col xl="3" sm="4">
            <Label className="fw-bold mb-0">{t("physical.addProduct.productName")} :</Label>
          </Col>
          <Col xl="8" sm="7">
            <Input
              name="product_name"
              id="validationCustom01"
              type="text"
              required
              value={formData.product_name}
              onChange={change("product_name")}
            />
            {errors?.product_name && <div className="errorMsg">{errors?.product_name}</div>}
          </Col>
        </Row>
        <div className="valid-feedback">Looks good!</div>
      </FormGroup>

      <FormGroup className="mb-3">
        <Row>
          <Col xl="3" sm="4">
            <Label className="fw-bold mb-0">{t("physical.addProduct.price")} :</Label>
          </Col>
          <Col sm="7" xl="8">
            <Input
              className="mb-0"
              name="product_price"
              id="validationCustom02"
              type="number"
              required
              value={formData.product_price}
              onChange={change("product_price")}
            />
            {errors?.product_price && <div className="errorMsg">{errors?.product_price}</div>}
          </Col>
          <div className="valid-feedback">Looks good!</div>
        </Row>
      </FormGroup>

      <FormGroup className="mb-3">
        <Row>
          <Col xl="3" sm="4">
            <Label className="fw-bold mb-0">{t("physical.addProduct.sku")}:</Label>
          </Col>
          <Col sm="7" xl="8">
            <Input
              name="product_sku"
              id="validationCustomUsername"
              type="text"
              required
              value={formData.product_sku}
              onChange={change("product_sku")}
            />
            {errors?.product_sku && <div className="errorMsg">{errors?.product_sku}</div>}
          </Col>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </Row>
      </FormGroup>

      <FormGroup className="mb-3">
        <Row>
          <Col xl="3" sm="4">
            <Label className="fw-bold mb-0">{t("physical.addProduct.color")} :</Label>
          </Col>
          <Col sm="7" xl="8">
            <Input
              name="product_color"
              id="validationCustomUsername"
              type="text"
              required
              value={formData.product_color}
              onChange={change("product_color")}
            />
            {errors?.product_color && <div className="errorMsg">{errors?.product_color}</div>}
          </Col>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </Row>
      </FormGroup>

      <FormGroup className="mb-3">
        <Row>
          <Col xl="3" sm="4">
            <Label className="fw-bold mb-0">{t("physical.addProduct.discount")} :</Label>
          </Col>
          <Col sm="7" xl="8">
            <Input
              name="product_discount"
              id="validationCustomUsername"
              type="text"
              required
              value={formData.product_discount}
              onChange={change("product_discount")}
            />
            {errors?.product_discount && <div className="errorMsg">{errors?.product_discount}</div>}
          </Col>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </Row>
      </FormGroup>

      <FormGroup className="mb-3">
        <Row>
          <Col xl="3" sm="4">
            <Label className="fw-bold mb-0">{t("physical.addProduct.metaTitle")} :</Label>
          </Col>
          <Col sm="7" xl="8">
            <Input
              name="product_meta_title"
              id="validationCustomUsername"
              type="text"
              required
              value={formData.product_meta_title}
              onChange={change("product_meta_title")}
            />
            {errors?.product_meta_title && <div className="errorMsg">{errors?.product_meta_title}</div>}
          </Col>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </Row>
      </FormGroup>

      <FormGroup className="mb-3">
        <Row>
          <Col xl="3" sm="4">
            <Label className="fw-bold mb-0">{t("physical.addProduct.metaDescription")} :</Label>
          </Col>
          <Col sm="7" xl="8">
            <Input
              name="product_meta_description"
              id="validationCustomUsername"
              type="text"
              required
              value={formData.product_meta_description}
              onChange={change("product_meta_description")}
            />
            {errors?.product_meta_description && <div className="errorMsg">{errors?.product_meta_description}</div>}
          </Col>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </Row>
      </FormGroup>

      <FormGroup className="mb-3">
        <Row>
          <Col xl="3" sm="4">
            <Label className="fw-bold mb-0">{t("physical.addProduct.productTags")} :</Label>
          </Col>
          <Col sm="7" xl="8">
            <Input
              name="product_tags"
              id="validationCustomUsername"
              type="text"
              required
              value={formData.product_tags}
              onChange={change("product_tags")}
            />
            {errors?.product_tags && <div className="errorMsg">{errors?.product_tags}</div>}
          </Col>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </Row>
      </FormGroup>

      <FormGroup>
        <Row>
          <Col xl="3" sm="4">
            <Label htmlFor="category" className="fw-bold mb-0">
              {t("physical.addProduct.category")} :
            </Label>
          </Col>
          <Col sm="7" xl="8">
            <Input
              id="category"
              type="select"
              name="product_category"
              value={formData.product_category || ""}
              onChange={change("product_category", "product_subcategory")}
            >
              <option value="" disabled>
                {t("physical.addProduct.selectCategory")}
              </option>
              {categories}
            </Input>
            {errors?.product_category && <div className="errorMsg">{errors?.product_category}</div>}
          </Col>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </Row>
      </FormGroup>

      <FormGroup>
        <Row>
          <Col xl="3" sm="4">
            <Label htmlFor="subcategory" className="fw-bold mb-0">
              {t("physical.addProduct.subCategory")}
            </Label>
          </Col>
          <Col sm="7" xl="8">
            <Input
              id="subcategory"
              type="select"
              name="product_subcategory"
              value={formData.product_subcategory || ""}
              onChange={change("product_subcategory")}
            >
              <option value="" disabled>
                {t("physical.addProduct.selectSubCategory")}
              </option>
              {subcategories}
            </Input>
            {errors?.product_subcategory && <div className="errorMsg">{errors?.product_subcategory}</div>}
          </Col>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </Row>
      </FormGroup>

      <FormGroup className="mb-3">
        <Row>
          <Col xl="3" sm="4">
            <Label className="fw-bold mb-0">{t("physical.addProduct.selectStatus")} :</Label>
          </Col>
          <Col xl="8" sm="7">
            <Input
              id="exampleFormControlSelect1"
              type="select"
              name="product_status"
              onChange={change("product_status")}
              value={formData.product_status}
            >
              <option value="" disabled>{t("physical.addProduct.selectStatus")}</option>
              <option value="Available">Available</option>
              <option value="Unavailable">Unavailable</option>
            </Input>
            {errors?.product_status && <div className="errorMsg">{errors?.product_status}</div>}
          </Col>
        </Row>
      </FormGroup>
    </Form>
  );
};

export default ProductCodeAndPrice;
