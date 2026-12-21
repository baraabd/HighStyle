import PurchaseCare, { ConsumableControl } from "../../PurchaseCare";
import { Fragment, useEffect, useState, useRef } from "react";
import { useMutation, useQuery } from "@apollo/client/react";
import { CREATE_PHYSICAL_PRODUCT, UPDATE_PHYSICAL_PRODUCT } from "../../../../GraphQL/Mutations/productMutation";
import { PHYSICAL_PRODUCT_BY_ID, type PhysicalProduct } from "@/GraphQL/Queries/productQueries";
import { useSearchParams } from "next/navigation";
import { toast } from "react-toastify";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import CommonCardHeader from "@/CommonComponents/CommonCardHeader";
import Spinner from "@/CommonComponents/Spinner";
import ProductCodePrice from "./ProductCodeAndPrice";
import CommonDropzone from "@/CommonComponents/CommonDropzone";
import ProductSizeAndDescription from "./ProductSizeAndDescription";
import TotalProducts from "./TotalProducts";
import SearchAttributes from "./SearchAttributes";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import { physicalproductSchema, validationErrors, splitValues, careDraft, careInput, type FormFields } from "@/utils/validation";
import { searchAttributeChanges, searchAttributeFields } from "@/utils/merchantCatalog";
import MerchantAiAssist, { type MerchantDraft } from "@/Components/Maison/MerchantAiAssist";

const initialFormState = {
    ...careDraft(),
    ...searchAttributeFields(),
    product_name: "", product_description: "", product_price: "", product_sku: "", product_size: "",
    images: [] as (string | File)[], product_category: "", product_color: "", product_discount: "", product_meta_title: "",
    product_meta_description: "", product_status: "", product_stockquantity: 0, product_tags: "", product_subcategory: "", deleteImages: [] as string[]
  };
export type PhysicalProps = FormFields<typeof initialFormState>;

const AddProduct = () => {
  const searchParams = useSearchParams();
  const id = searchParams.get("id");
  const aiMode = !id && searchParams.get("mode") === "ai";
  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);
  const { data: physicalProductByID, loading, refetch, error } = useQuery<{ physicalProduct: PhysicalProduct | null }>(PHYSICAL_PRODUCT_BY_ID, {
    variables: { physicalProductId: id }, skip: !id,
  });
  const [formData, setFormData] = useState(initialFormState);
  const [isHydrated, setIsHydrated] = useState(false);
  const saveLock = useRef(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  useEffect(() => { setIsHydrated(true); }, []);
  useEffect(() => {
    if (physicalProductByID?.physicalProduct && isHydrated) {
      const product = physicalProductByID.physicalProduct;
      setFormData({
        ...careDraft(product),
        ...searchAttributeFields(product),
        product_name: product.title || "", product_description: product.description || "",
        product_price: product.price?.toString() || "", product_sku: product.SKU || "",
        product_size: (product.sizes || []).join(", "), images: product.images || [],
        product_category: product.category?.id || "", product_color: (product.colors || []).join(", "),
        product_discount: product.discount?.toString() || "", product_meta_title: product.metaTitle || "",
        product_meta_description: product.metaDescription || "", product_status: product.status || "",
        product_stockquantity: product.stockQuantity || 0, product_tags: (product.tags || []).join(", "),
        product_subcategory: product.subcategory?.id || "", deleteImages: []
      });
    } else if (!id) { setFormData(initialFormState); }
  }, [physicalProductByID, isHydrated, id]);
  const [createPhysicalProduct] = useMutation<{ createPhysicalProduct: { id: string } | null }>(CREATE_PHYSICAL_PRODUCT);
  const [updatePhysicalProduct] = useMutation<{ updatePhysicalProduct: { id: string } | null }>(UPDATE_PHYSICAL_PRODUCT);
  const handleValidSubmit = async () => {
    if (saveLock.current) return;
    saveLock.current = true; setSaving(true); setErrors({});
    try {
      const validated = await physicalproductSchema.validate(formData, { abortEarly: false });
      const input = {
        ...careInput(formData),
        ...searchAttributeChanges(validated, id ? physicalProductByID?.physicalProduct : null),
        SKU: formData.product_sku?.trim() || "", category: formData.product_category?.trim() || "",
        colors: splitValues(formData.product_color),
        description: formData.product_description?.trim() || "", discount: parseFloat(formData.product_discount) || 0,
        metaDescription: formData.product_meta_description?.trim() || "", metaTitle: formData.product_meta_title?.trim() || "",
        price: parseFloat(formData.product_price) || 0,
        sizes: splitValues(formData.product_size),
        status: formData.product_status?.trim() || "Unavailable", stockQuantity: formData.product_stockquantity || 0,
        subcategory: formData.product_subcategory?.trim() || "",
        tags: splitValues(formData.product_tags), title: formData.product_name?.trim() || "",
      };
      if (id) {
        const { data } = await updatePhysicalProduct({ variables: { updatePhysicalProductId: id, input,
          images: formData.images.filter(image => image instanceof File), deleteImages: formData.deleteImages } });
        if (!data?.updatePhysicalProduct?.id) throw new Error("Save failed");
        toast.success("Product updated successfully."); await refetch();
      } else {
        const { data } = await createPhysicalProduct({ variables: { input, images: formData.images } });
        if (!data?.createPhysicalProduct?.id) throw new Error("Save failed");
        toast.success("Product created successfully."); setFormData(initialFormState);
      }
    } catch (error) {
      const issues = validationErrors(error);
      if (issues) setErrors(issues);
      else toast.error(error instanceof Error ? error.message : "Product could not be saved");
    } finally { saveLock.current = false; setSaving(false); }
  };
  if (!isHydrated || loading) return <div className="d-flex justify-content-center py-5"><Spinner style={{ color: "#ff8084" }} /></div>;
  if (error) return <div>Error: {error.message}</div>;
  if (physicalProductByID?.physicalProduct?.cjCountryCode) return <p className="md-studio-warning" role="status">
    {i18LangStatus === "ar" ? "هذا الصنف مرتبط بمستودع CJ. تُحدّث بياناته من خلال المزامنة." : "This listing is managed through CJ warehouse sync."}
  </p>;
  return <Fragment>
    <CommonBreadcrumb title={id ? t("modalTitle.editProduct") : t("modalTitle.addProduct")} parent={t("type.physical")} />
    <section className="md-product-hero"><small>HIGHSTYLE / PRODUCT MERCHANDISING</small>
      <h2>{id ? (i18LangStatus === "ar" ? "تعديل المنتج" : "Edit product") : (i18LangStatus === "ar" ? "إضافة منتج جديد" : "Add a new product")}</h2>
      <p>{i18LangStatus === "ar" ? "أضف التفاصيل والصور والمقاسات، ثم راجع المعلومات قبل الإرسال." : "Manage editorial product details, imagery and sizes before submission."}</p>
    </section>
    {aiMode && <MerchantAiAssist ar={i18LangStatus === "ar"} onApply={(draft: MerchantDraft, photo: File | null) => {
      setFormData(previous => {
        const images = (previous.images || []).filter(Boolean);
        return { ...previous, product_name: draft.title, product_description: draft.description, product_meta_title: draft.metaTitle,
          product_meta_description: draft.metaDescription, product_color: draft.colors.join(", "), product_tags: draft.tags.join(", "),
          images: photo && images.length < 5 && !images.includes(photo) ? [...images, photo] : images };
      });
    }} />}
    <div className="container-fluid md-product-editor"><div className="row"><div className="col-sm-12"><div className="card md-editor-card">
      <CommonCardHeader title={id ? t("modalTitle.editProduct") : t("modalTitle.addProduct")} />
      <div className="card-body"><div className="row product-adding">
        <div className="col-xl-5">
          <CommonDropzone formData={formData} setFormData={setFormData} />
          {errors.images && <p role="alert">{errors.images}</p>}
        </div>
        <div className="col-xl-7"><div className="needs-validation add-product-form">
          <ProductCodePrice formData={formData} setFormData={setFormData} errors={errors} />
          <TotalProducts formData={formData} setFormData={setFormData} errors={errors} />
          <SearchAttributes formData={formData} setFormData={setFormData} errors={errors} />
          <ProductSizeAndDescription formData={formData} setFormData={setFormData} errors={errors} />
          <PurchaseCare ar={i18LangStatus === "ar"} formData={formData} setFormData={setFormData} errors={errors} />
          <ConsumableControl ar={i18LangStatus === "ar"} tags={formData.product_tags}
            onChange={product_tags => setFormData(previous => ({ ...previous, product_tags }))} />
          <div className="offset-xl-3 offset-sm-4">
            <button className="btn btn-primary" type="submit" data-testid="save-physical-product" disabled={saving} onClick={handleValidSubmit}>{id ? t("physical.addProduct.edit") : t("physical.addProduct.add")}</button>
            <button className="btn btn-light" type="button" disabled={saving} onClick={() => setFormData(initialFormState)}>{t("physical.addProduct.discard")}</button>
          </div>
        </div></div>
      </div></div>
    </div></div></div></div>
  </Fragment>;
};
export default AddProduct;
