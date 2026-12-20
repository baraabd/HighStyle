import { textField, licenseTypes } from "@/utils/validation";
import type { DigitalProps } from "./index";
import CommonCardHeader from "@/CommonComponents/CommonCardHeader";
import { useCategoryOptions } from "@/Components/Products/CategoryOptions";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";

const GeneralForm = ({ formData, setFormData, errors }: DigitalProps) => {

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  const change = textField(setFormData);
  const { categories, subcategories } = useCategoryOptions("Digital", formData.category);

  return (
    <div className="card">
      <CommonCardHeader title={t("digital.add_product.General")} />
      <div className="card-body">
        <div className="digital-add needs-validation">
          <div className="mb-3">
            <label className="col-form-label pt-0">
              <span>*</span> {t("digital.add_product.Title")}
            </label>
            <input
              className="form-control"
              id="validationCustom01"
              type="text"
              name="title"
              value={formData.title}
              onChange={change("title")}
              required
            />
            {errors?.title && <div className="errorMsg">{errors?.title}</div>}
          </div>
          <div className="mb-3">
            <label className="col-form-label pt-0">
              <span>*</span> {t("digital.add_product.SKU")}
            </label>
            <input
              className="form-control"
              id="validationCustom02"
              type="text"
              name="SKU"
              value={formData.SKU}
              onChange={change("SKU")}
              required
            />
            {errors?.SKU && <div className="errorMsg">{errors?.SKU}</div>}
          </div>
          <div className="mb-3">
            <label className="col-form-label">
              <span>*</span> {t("digital.add_product.Categories")}
            </label>
            <select
              className="form-select"
              name="category"
              value={formData.category || ""}
              onChange={change("category", "subcategory")}
              required
            >
              <option value="">--Select--</option>
              {categories}
            </select>
            {errors?.category && <div className="errorMsg">{errors?.category}</div>}
          </div>
          <div className="mb-3">
            <label className="col-form-label">
              <span>*</span> {t("digital.add_product.Subcategory")}
            </label>
            <select
              className="form-select"
              name="subcategory"
              value={formData.subcategory || ""}
              onChange={change("subcategory")}
              required
            >
              <option value="" disabled>--Select--</option>
              {subcategories}
            </select>
            {errors?.subcategory && <div className="errorMsg">{errors?.subcategory}</div>}
          </div>
          <div className="mb-3">
            <label className="col-form-label">
              <span>*</span> {t("digital.add_product.Product Price")}
            </label>
            <input
              className="form-control"
              id="validationCustom03"
              type="text"
              name="price"
              value={formData.price}
              onChange={change("price")}
              required
            />
            {errors?.price && <div className="errorMsg">{errors?.price}</div>}
          </div>
          <div className="mb-3">
            <label className="col-form-label">
              <span>*</span> {t("digital.add_product.Compatibility")}
            </label>
            <input
              className="form-control"
              id="validationCustom04"
              type="text"
              name="compatibility"
              value={formData.compatibility}
              onChange={change("compatibility")}
              required
            />
            {errors?.compatibility && <div className="errorMsg">{errors?.compatibility}</div>}
          </div>
          <div className="mb-3">
            <label className="col-form-label">
              <span>*</span> {t("digital.add_product.Discount")}
            </label>
            <input
              className="form-control"
              id="validationCustom05"
              type="text"
              name="discount"
              value={formData.discount}
              onChange={change("discount")}
              required
            />
            {errors?.discount && <div className="errorMsg">{errors?.discount}</div>}
          </div>
          <div className="mb-3">
            <label className="col-form-label">
              <span>*</span> {t("digital.add_product.File Format")}
            </label>
            <input
              className="form-control"
              id="validationCustom06"
              type="text"
              name="fileFormat"
              value={formData.fileFormat}
              onChange={change("fileFormat")}
              required
            />
            {errors?.fileFormat && <div className="errorMsg">{errors?.fileFormat}</div>}
          </div>
          <div className="mb-3">
            <label className="col-form-label">
              <span>*</span> {t("digital.add_product.File Size")}
            </label>
            <input
              className="form-control"
              id="validationCustom07"
              type="text"
              name="fileSize"
              value={formData.fileSize}
              onChange={change("fileSize")}
              required
            />
            {errors?.fileSize && <div className="errorMsg">{errors?.fileSize}</div>}
          </div>
          <div className="mb-3">
            <label className="col-form-label">
              <span>*</span> {t("digital.add_product.License Type")}
            </label>
            <select
              className="form-select"
              id="validationCustom08"
              name="licenseType"
              value={formData.licenseType}
              onChange={change("licenseType")}
              required
            >
              <option value="" disabled>—</option>
              {licenseTypes.map(value => <option key={value} value={value}>{value.replace("_", " ")}</option>)}
            </select>
            {errors?.licenseType && <div className="errorMsg">{errors?.licenseType}</div>}
          </div>
          <div className="mb-3">
            <label className="col-form-label">
              <span>*</span> {t("digital.add_product.Tags")}
            </label>
            <input
              className="form-control"
              id="validationCustom09"
              type="text"
              name="tags"
              value={formData.tags}
              onChange={change("tags")}
              required
            />
            {errors?.tags && <div className="errorMsg">{errors?.tags}</div>}
          </div>
          <div className="mb-3">
            <label className="col-form-label">
              <span>*</span> {t("digital.add_product.Version")}
            </label>
            <input
              className="form-control"
              id="validationCustom10"
              type="text"
              name="version"
              value={formData.version}
              onChange={change("version")}
              required
            />
            {errors?.version && <div className="errorMsg">{errors?.version}</div>}
          </div>
          <div className="mb-3">
            <label className="col-form-label">
              <span>*</span> {t("digital.add_product.Status")}
            </label>
            <select
              className="form-select"
              name="status"
              value={formData.status}
              onChange={change("status")}
              required
            >
              <option value="" disabled>--Select--</option>
              <option value="Available">Available</option>
              <option value="Unavailable">Unavailable</option>
            </select>
            {errors?.status && <div className="errorMsg">{errors?.status}</div>}
          </div>
        </div>
      </div>
    </div>
  );
};

export default GeneralForm;
