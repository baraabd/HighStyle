import type { PhysicalProps } from "./index";
import MDEditor from "@uiw/react-md-editor";
import { splitValues } from "@/utils/validation";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";

const ProductSizeAndDescription: React.FC<PhysicalProps> = ({
  formData,
  setFormData,
  errors
}) => {
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  const handleDescriptionChange = (value: string | undefined) => {
    setFormData((prevState) => ({
      ...prevState,
      product_description: value || "",
    }));
  };

  const handleSizeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedSize = e.target.value;
    setFormData((prevState) => ({
      ...prevState,
      product_size: selectedSize,
    }));
  };

  const AVAILABLE_SIZES = ["XXS","XS","S","M","L","XL","XXL","3XL","4XL","ONE SIZE"];
  const selectedSizes = splitValues(formData.product_size);
  const toggleSize = (size: string) => {
    setFormData(previous => {
      const current = splitValues(previous.product_size);
      return { ...previous, product_size: (current.includes(size) ? current.filter(value => value !== size) : [...current, size]).join(", ") };
    });
  };

  return (
    <form>
      <div className="mb-3">
        <div className="row">
          <div className="col-sm-4 col-xl-3">
            <label className="form-label fw-bold mb-0">{t("physical.addProduct.selectSize")} :</label>
          </div>
          <div className="col-sm-7 col-xl-8">
            <div className="md-size-chooser" role="group" aria-label={t("physical.addProduct.selectSize")}>
              {AVAILABLE_SIZES.map(size => <button key={size} type="button"
                aria-pressed={selectedSizes.includes(size)}
                onClick={() => toggleSize(size)}>{size}</button>)}
            </div>
            <p className="md-size-chooser-note">{i18LangStatus === "ar"
              ? "يمكنك اختيار أكثر من مقاس. المخزون الحالي إجمالي للمنتج؛ مخزون كل مقاس يحتاج ترحيلًا منفصلًا."
              : "Select multiple sizes. Stock is currently tracked per product; per-size stock requires a separate data migration."}</p>
            <input
              className="form-control digits"
              type="text"
              id="exampleFormControlSelect1"
              aria-label={t("physical.addProduct.selectSize")}
              placeholder="XS, S, M, L, XL"
              onChange={handleSizeChange}
              value={formData.product_size}
            />
            {errors?.product_size && <div className="errorMsg">{errors?.product_size}</div>}
          </div>
        </div>
      </div>
      <div className="mb-3">
        <div className="row">
          <div className="col-sm-4 col-xl-3">
            <label className="form-label fw-bold">{t("physical.addProduct.addDescription")} :</label>
          </div>
          <div className="col-sm-7 col-xl-8 description-sm">
            <MDEditor value={formData.product_description} onChange={handleDescriptionChange} />
            {errors?.product_description && <div className="errorMsg">{errors?.product_description}</div>}
          </div>
        </div>
      </div>
    </form>
  );
};

export default ProductSizeAndDescription;
