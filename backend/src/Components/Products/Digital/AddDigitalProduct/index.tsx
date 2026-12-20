import PurchaseCare from "../../PurchaseCare";
import CommonBreadcrumb from "@/CommonComponents/CommonBreadcrumb";
import { Fragment, useEffect, useState } from "react";
import Spinner from "@/CommonComponents/Spinner";
import GeneralForm from "./GeneralForm";
import MetaDataForm from "./MetaDataForm";
import DescriptionForm from "./DescriptionForm";
import CommonDropzone, { type ImageFields } from "@/CommonComponents/CommonDropzone";
import { useMutation, useQuery } from "@apollo/client/react";
import { CREATE_DIGITAL_PRODUCT, UPDATE_DIGITAL_PRODUCT } from "../../../../GraphQL/Mutations/productMutation";
import { toast } from "react-toastify";
import { useSearchParams } from "next/navigation";
import { DIGITAL_PRODUCT_BY_ID, type DigitalProduct } from "@/GraphQL/Queries/productQueries";
import { useAppSelector } from "@/Redux/Hooks";
import { useTranslation } from "@/app/i18n/client";
import { digitalproductSchema, validationErrors, splitValues, careDraft, careInput, type FormFields } from "@/utils/validation";

const initialForm = {
    ...careDraft(),
    title: "",
    SKU: "",
    category: "",
    compatibility: "",
    description: "",
    price: "",
    discount: "",
    status: "",
    metaTitle: "",
    metaDescription: "",
    fileFormat: "",
    fileSize: "",
    licenseType: "",
    subcategory: "",
    tags: "",
    version: "",
    images: [],
    deleteImages: []
  };
type DigitalFields = Omit<typeof initialForm, keyof ImageFields> & ImageFields;
export type DigitalProps = FormFields<DigitalFields>;

const AddDigitalProduct = () => {
  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const searchParams = useSearchParams();
  const id = searchParams.get("id");

  // Ensure `useQuery` is not conditionally rendered
  const { data: digitalProductByID, loading, error, refetch } = useQuery<{ digitalProduct: DigitalProduct | null }>(DIGITAL_PRODUCT_BY_ID, {
    variables: { digitalProductId: id },
    skip: !id,
  });

  const { i18LangStatus } = useAppSelector((store) => store.LangReducer);
  const { t } = useTranslation(i18LangStatus);

  const [formData, setFormData] = useState<DigitalFields>(initialForm);
  const [createDigitalProduct, creating] = useMutation<{ createDigitalProduct: { id: string } | null }>(CREATE_DIGITAL_PRODUCT);
  const [updateDigitalProduct, updating] = useMutation<{ updateDigitalProduct: { id: string } | null }>(UPDATE_DIGITAL_PRODUCT);

  // UseEffect for form data population
  useEffect(() => {
    if (digitalProductByID?.digitalProduct) {
      const product = digitalProductByID.digitalProduct;
      setFormData({
        ...careDraft(product),
        title: product.title || "",
        SKU: product.SKU || "",
        category: product.category?.id || "",
        compatibility: product.compatibility?.join(", ") || "",
        description: product.description || "",
        price: product.price.toString() || "",
        discount: product.discount?.toString() || "",
        status: product.status || "",
        metaTitle: product.metaTitle || "",
        metaDescription: product.metaDescription || "",
        fileFormat: product.fileFormat || "",
        fileSize: product.fileSize || "",
        licenseType: product.licenseType || "",
        subcategory: product.subcategory?.id || "",
        tags: product.tags?.join(", ") || "",
        version: product.version || "",
        images: product.images || [],
        deleteImages: []
      });
    } else if (!id) setFormData(initialForm);
  }, [digitalProductByID, id]);

  const handleValidSubmit = async () => {
    setErrors({});
    try {
      const { images, deleteImages, ...fields } = formData;
      await digitalproductSchema.validate(fields, { abortEarly: false });
      const input = {
        ...fields, ...careInput(fields), price: Number(fields.price), discount: Number(fields.discount),
        compatibility: splitValues(fields.compatibility), tags: splitValues(fields.tags),
      };
      const variables = { input, images: images.filter(image => image instanceof File) };
      if (id) {
        const { data } = await updateDigitalProduct({ variables: { ...variables, updateDigitalProductId: id, deleteImages } });
        if (!data?.updateDigitalProduct?.id) throw new Error("Save failed");
        await refetch();
      } else {
        const { data } = await createDigitalProduct({ variables });
        if (!data?.createDigitalProduct?.id) throw new Error("Save failed");
        setFormData(initialForm);
      }
      toast.success(id ? "Digital product updated" : "Digital product created");
    } catch (error) {
      const fields = validationErrors(error);
      if (fields) setErrors(fields);
      else toast.error(error instanceof Error ? error.message : "Product could not be saved");
    }
  };

  if (loading)
    return (
      <div className="d-flex justify-content-center py-5">
        <Spinner style={{ color: "#ff8084" }} />
      </div>
    );

  if (error) return <div>Error: {error.message}</div>;


  return (
    <Fragment>
      <CommonBreadcrumb title={id ? t('digital.add_product.Edit Products') : t('digital.add_product.Add Products')} parent={t('digital.add_product.Digital')} />
      <div className="container-fluid">
        <div className="row product-adding">
          <div className="col-xl-6">
            <GeneralForm formData={formData} setFormData={setFormData} errors={errors} />
          </div>
          <div className="col-xl-6">
            <CommonDropzone formData={formData} setFormData={setFormData} />
            <DescriptionForm formData={formData} setFormData={setFormData} errors={errors} />
            <MetaDataForm formData={formData} setFormData={setFormData} errors={errors} />
            <PurchaseCare ar={i18LangStatus === "ar"} formData={formData} setFormData={setFormData} errors={errors} />
            <div className="offset-xl-3 offset-sm-4 mt-3 d-flex gap-2">
              <button className="btn btn-primary" type="submit" disabled={creating.loading || updating.loading} onClick={handleValidSubmit}>
                {id ? t('digital.add_product.Update') : t('digital.add_product.Add')}
              </button>
              <button className="btn btn-light" type="button" onClick={() => setFormData(initialForm)}>{t('digital.add_product.Discard')}</button>
            </div>
          </div>
        </div>
      </div>
    </Fragment>
  );
};

export default AddDigitalProduct;
