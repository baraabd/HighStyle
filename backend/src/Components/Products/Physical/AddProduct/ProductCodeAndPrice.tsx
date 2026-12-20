import { textField } from "@/utils/validation";
import type { PhysicalProps } from "./index";
import { useCategoryOptions } from "@/Components/Products/CategoryOptions";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";

const ProductCodeAndPrice: React.FC<PhysicalProps> = ({ formData, setFormData, errors }) => {
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);
  const change = textField(setFormData);
  const { categories, subcategories } = useCategoryOptions("Physical", formData.product_category);

  return (
    <form className="form-label-center">
      <div className="mb-3">
        <div className="row">
          <div className="col-sm-4 col-xl-3">
            <label className="form-label fw-bold mb-0">{t("physical.addProduct.productName")} :</label>
          </div>
          <div className="col-sm-7 col-xl-8">
            <input
              className="form-control"
              name="product_name"
              id="validationCustom01"
              type="text"
              required
              value={formData.product_name}
              onChange={change("product_name")}
            />
            {errors?.product_name && <div className="errorMsg">{errors?.product_name}</div>}
          </div>
        </div>
        <div className="valid-feedback">Looks good!</div>
      </div>

      <div className="mb-3">
        <div className="row">
          <div className="col-sm-4 col-xl-3">
            <label className="form-label fw-bold mb-0">{t("physical.addProduct.price")} :</label>
          </div>
          <div className="col-sm-7 col-xl-8">
            <input
              className="form-control mb-0"
              name="product_price"
              id="validationCustom02"
              type="number"
              required
              value={formData.product_price}
              onChange={change("product_price")}
            />
            {errors?.product_price && <div className="errorMsg">{errors?.product_price}</div>}
          </div>
          <div className="valid-feedback">Looks good!</div>
        </div>
      </div>

      <div className="mb-3">
        <div className="row">
          <div className="col-sm-4 col-xl-3">
            <label className="form-label fw-bold mb-0">{t("physical.addProduct.sku")}:</label>
          </div>
          <div className="col-sm-7 col-xl-8">
            <input
              className="form-control"
              name="product_sku"
              id="validationCustomUsername"
              type="text"
              required
              value={formData.product_sku}
              onChange={change("product_sku")}
            />
            {errors?.product_sku && <div className="errorMsg">{errors?.product_sku}</div>}
          </div>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </div>
      </div>

      <div className="mb-3">
        <div className="row">
          <div className="col-sm-4 col-xl-3">
            <label className="form-label fw-bold mb-0">{t("physical.addProduct.color")} :</label>
          </div>
          <div className="col-sm-7 col-xl-8">
            <input
              className="form-control"
              name="product_color"
              id="validationCustomUsername"
              type="text"
              required
              value={formData.product_color}
              onChange={change("product_color")}
            />
            {errors?.product_color && <div className="errorMsg">{errors?.product_color}</div>}
          </div>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </div>
      </div>

      <div className="mb-3">
        <div className="row">
          <div className="col-sm-4 col-xl-3">
            <label className="form-label fw-bold mb-0">{t("physical.addProduct.discount")} :</label>
          </div>
          <div className="col-sm-7 col-xl-8">
            <input
              className="form-control"
              name="product_discount"
              id="validationCustomUsername"
              type="text"
              required
              value={formData.product_discount}
              onChange={change("product_discount")}
            />
            {errors?.product_discount && <div className="errorMsg">{errors?.product_discount}</div>}
          </div>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </div>
      </div>

      <div className="mb-3">
        <div className="row">
          <div className="col-sm-4 col-xl-3">
            <label className="form-label fw-bold mb-0">{t("physical.addProduct.metaTitle")} :</label>
          </div>
          <div className="col-sm-7 col-xl-8">
            <input
              className="form-control"
              name="product_meta_title"
              id="validationCustomUsername"
              type="text"
              required
              value={formData.product_meta_title}
              onChange={change("product_meta_title")}
            />
            {errors?.product_meta_title && <div className="errorMsg">{errors?.product_meta_title}</div>}
          </div>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </div>
      </div>

      <div className="mb-3">
        <div className="row">
          <div className="col-sm-4 col-xl-3">
            <label className="form-label fw-bold mb-0">{t("physical.addProduct.metaDescription")} :</label>
          </div>
          <div className="col-sm-7 col-xl-8">
            <input
              className="form-control"
              name="product_meta_description"
              id="validationCustomUsername"
              type="text"
              required
              value={formData.product_meta_description}
              onChange={change("product_meta_description")}
            />
            {errors?.product_meta_description && <div className="errorMsg">{errors?.product_meta_description}</div>}
          </div>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </div>
      </div>

      <div className="mb-3">
        <div className="row">
          <div className="col-sm-4 col-xl-3">
            <label className="form-label fw-bold mb-0">{t("physical.addProduct.productTags")} :</label>
          </div>
          <div className="col-sm-7 col-xl-8">
            <input
              className="form-control"
              name="product_tags"
              id="validationCustomUsername"
              type="text"
              required
              value={formData.product_tags}
              onChange={change("product_tags")}
            />
            {errors?.product_tags && <div className="errorMsg">{errors?.product_tags}</div>}
          </div>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </div>
      </div>

      <div className="mb-3">
        <div className="row">
          <div className="col-sm-4 col-xl-3">
            <label className="form-label fw-bold mb-0" htmlFor="category">
              {t("physical.addProduct.category")} :
            </label>
          </div>
          <div className="col-sm-7 col-xl-8">
            <select
              className="form-select"
              id="category"
              name="product_category"
              value={formData.product_category || ""}
              onChange={change("product_category", "product_subcategory")}
            >
              <option value="" disabled>
                {t("physical.addProduct.selectCategory")}
              </option>
              {categories}
            </select>
            {errors?.product_category && <div className="errorMsg">{errors?.product_category}</div>}
          </div>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </div>
      </div>

      <div className="mb-3">
        <div className="row">
          <div className="col-sm-4 col-xl-3">
            <label className="form-label fw-bold mb-0" htmlFor="subcategory">
              {t("physical.addProduct.subCategory")}
            </label>
          </div>
          <div className="col-sm-7 col-xl-8">
            <select
              className="form-select"
              id="subcategory"
              name="product_subcategory"
              value={formData.product_subcategory || ""}
              onChange={change("product_subcategory")}
            >
              <option value="" disabled>
                {t("physical.addProduct.selectSubCategory")}
              </option>
              {subcategories}
            </select>
            {errors?.product_subcategory && <div className="errorMsg">{errors?.product_subcategory}</div>}
          </div>
          <div className="invalid-feedback offset-sm-4 offset-xl-3">Please choose Valid Code.</div>
        </div>
      </div>

      <div className="mb-3">
        <div className="row">
          <div className="col-sm-4 col-xl-3">
            <label className="form-label fw-bold mb-0">{t("physical.addProduct.selectStatus")} :</label>
          </div>
          <div className="col-sm-7 col-xl-8">
            <select
              className="form-select"
              id="exampleFormControlSelect1"
              name="product_status"
              onChange={change("product_status")}
              value={formData.product_status}
            >
              <option value="" disabled>{t("physical.addProduct.selectStatus")}</option>
              <option value="Available">Available</option>
              <option value="Unavailable">Unavailable</option>
            </select>
            {errors?.product_status && <div className="errorMsg">{errors?.product_status}</div>}
          </div>
        </div>
      </div>
    </form>
  );
};

export default ProductCodeAndPrice;
