import * as Yup from "yup";

export const passwordValidation = Yup.string()
  .min(6, "Password must be at least 6 characters")
  .required("Password required");

export const loginSchema = Yup.object().shape({
  email: Yup.string().email("Invalid email format").required("Email is required"),
  password: passwordValidation,
});
export function validationErrors(error: unknown) {
  if (!(error instanceof Yup.ValidationError)) return null;
  const messages: Record<string, string> = {};
  for (const issue of error.inner.length ? error.inner : [error]) {
    if (issue.path) messages[issue.path] = issue.message;
  }
  return messages;
}

export type FormFields<T> = {
  formData: T;
  setFormData: React.Dispatch<React.SetStateAction<T>>;
  errors: Record<string, string>;
};

type TextKey<T> = { [K in keyof T]-?: T[K] extends string ? K : never }[keyof T];

export function textField<T>(setFormData: FormFields<T>["setFormData"]) {
  return (key: TextKey<T>, reset?: TextKey<T>) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const { value } = event.currentTarget;
      setFormData(previous => ({ ...previous, [key]: value, ...(reset !== undefined && { [reset]: "" }) }));
    };
}

const categoryFields = {
  name: Yup.string().trim().min(3, "Name must be at least 3 characters").required("Name is required"),
  type: Yup.string().oneOf(["Physical", "Digital"], "Invalid type selected").required("Type is required"),
  image: Yup.mixed<File>().required("Image is required")
    .test("fileType", "Only JPEG or PNG files are allowed", value => ["image/jpeg", "image/png", "image/jpg"].includes(value.type)),
};
export const subCategorySchema = Yup.object({
  ...categoryFields,
  description: Yup.string().min(5, "Description must be at least 5 characters").required("Description is required"),
  category: Yup.string().required("Category is required"),
});
export const categorySchema = Yup.object({ ...categoryFields, description: Yup.string().optional() });
export function splitValues(text: string) {
  return text.split(",").map(value => value.trim()).filter(Boolean);
}

type ProductCare = { warrantyMonths: number | null; manualText: string | null };
export type CareDraft = { warrantyMonths: string; manualText: string };

export function careDraft(product?: ProductCare): CareDraft {
  return { warrantyMonths: product?.warrantyMonths?.toString() ?? "", manualText: product?.manualText ?? "" };
}

export function careInput({ warrantyMonths, manualText }: CareDraft): ProductCare {
  return { warrantyMonths: warrantyMonths.trim() ? Number(warrantyMonths) : null, manualText: manualText.trim() || null };
}

export function toggleConsumable(tags: string, enabled: boolean) {
  const values = splitValues(tags).filter(value => value !== "consumable");
  if (enabled) values.push("consumable");
  return values.join(", ");
}

const purchaseCareFields = {
  warrantyMonths: Yup.number().transform((value, raw) => raw === "" ? undefined : value)
    .typeError("Enter warranty months as a number").integer("Use whole months")
    .min(1, "Enter at least one month").max(600, "Warranty cannot exceed 600 months"),
  manualText: Yup.string().max(20000, "Limit the manual to 20,000 characters"),
};

export const physicalproductSchema = Yup.object().shape({
  ...purchaseCareFields,
  product_name: Yup.string().required("Product name is required").min(3, "Product name must be at least 3 characters"),
  product_price: Yup.number().typeError("Price must be a number").positive("Price must be greater than zero").required("Price is required"),
  product_sku: Yup.string().matches(/^[A-Za-z0-9_-]+$/, "Invalid SKU format").required("SKU is required"),
  product_color: Yup.string().required("Color is required"),
  product_discount: Yup.number()
    .transform((value, original) => typeof original === "string" && /^\d+(?:\.\d+)?%?$/.test(original.trim()) ? Number(original.trim().replace(/%$/, "")) : value)
    .typeError("Discount must be a percentage from 0 to 100").min(0, "Discount cannot be negative").max(100, "Discount cannot exceed 100%").required("Discount is required"),
  product_meta_title: Yup.string().required("Meta title is required").min(5, "Meta title must be at least 5 characters"),
  product_meta_description: Yup.string().required("Meta description is required").min(10, "Meta description must be at least 10 characters"),
  product_tags: Yup.string().required("Tags are required"),
  product_category: Yup.string().required("Category is required"),
  product_subcategory: Yup.string().required("Subcategory is required"),
  product_status: Yup.string().oneOf(["Available", "Unavailable"], "Invalid status").required("Product status is required"),
  images: Yup.array().of(Yup.mixed().test("fileType", "Only images are allowed", value => {
    if (!value || typeof value === "string") return true;
    return value instanceof File && value.type.startsWith("image/");
  })).min(1, "At least one image is required"),
  product_size: Yup.string().required("Product size is required"),
  product_description: Yup.string().min(10, "Description must be at least 10 characters").required("Product description is required"),
  product_stockquantity: Yup.number().integer("Quantity must be a whole number").min(0, "Quantity cannot be negative").required("Quantity is required"),
  deliveryDays: Yup.number().nullable().default(null).transform((value, raw: unknown) => {
    if (typeof raw !== "string") return value;
    // Both Arabic digit ranges start at a multiple of 16.
    const digits = raw.trim().replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
    if (!digits) return null;
    return /^\d+$/.test(digits) ? Number(digits) : NaN;
  }).integer().min(0).max(365),
  rainproof: Yup.boolean().nullable().default(null).transform((value, raw: unknown) => raw === "" ? null : value),
});
export const licenseTypes = ["single_use", "multi_use", "lifetime"] as const;
export const digitalproductSchema = Yup.object().shape({
  ...purchaseCareFields,
  title: Yup.string().required("Title is required").min(3, "Title must be at least 3 characters").max(100, "Title cannot exceed 100 characters"),
  SKU: Yup.string().required("SKU is required").matches(/^[A-Za-z0-9_-]+$/, "SKU must be alphanumeric"),
  category: Yup.string().required("Category is required"), subcategory: Yup.string().required("Subcategory is required"),
  price: Yup.number().typeError("Price must be a valid number").positive("Price must be greater than zero").max(100000, "Price cannot exceed 100,000").required("Price is required"),
  compatibility: Yup.string().required("Compatibility is required").min(2, "Compatibility must be at least 2 characters"),
  discount: Yup.number().typeError("Discount must be a valid number").min(0, "Discount cannot be negative").max(100, "Discount cannot exceed 100%").required("Discount is required"),
  fileFormat: Yup.string().required("File Format is required").matches(/^[A-Za-z0-9.,\s]+$/, "Invalid file format"),
  fileSize: Yup.string().required("File Size is required").matches(/^\d+(\.\d+)?\s?(MB|GB|KB)$/, "Invalid file size format (e.g., 5 MB)"),
  licenseType: Yup.string().oneOf(licenseTypes).required("License type is required"),
  tags: Yup.string().required("Tags are required").matches(/^[A-Za-z0-9,.\s]+$/, "Invalid tags format"),
  version: Yup.string().required("Version is required").matches(/^\d+(\.\d+)*$/, "Invalid version format (e.g., 1.0.0)"),
  status: Yup.string().required("Status is required").oneOf(["Available", "Unavailable"], "Invalid status"),
  metaTitle: Yup.string().required("Meta title is required").min(5, "Meta title must be at least 5 characters"),
  metaDescription: Yup.string().required("Meta description is required").min(10, "Meta description must be at least 10 characters"),
  description: Yup.string().min(10, "Description must be at least 10 characters").required("Description is required"),
});
export const couponSchema = Yup.object().shape({
  name: Yup.string().trim().required("Name is required").min(3, "Name must be at least 3 characters").max(50, "Name must be at most 50 characters"),
  code: Yup.string().trim().required("Coupon code is required").matches(/^[A-Z0-9]+$/, "Code must be uppercase letters or numbers").min(5, "Coupon code must be at least 5 characters").max(20, "Coupon code must be at most 20 characters"),
  startDate: Yup.date().required("Start date is required").test("not-past", "Start date cannot be in the past", (date, ctx) => Boolean(ctx.options.context?.editing) || date.getTime() >= new Date().setHours(0,0,0,0)),
  endDate: Yup.date().required("End date is required").min(Yup.ref("startDate"), "End date must be after start date"),
  allowFreeShipping: Yup.boolean(),
  quantity: Yup.number().typeError("Quantity must be a number").integer("Quantity must be a whole number").min(0, "Quantity cannot be negative").required("Quantity is required"),
  discountType: Yup.string().required("Discount type is required"),
  discountValue: Yup.number().typeError("Discount value must be a number").min(1, "Discount value must be at least 1").required("Discount value is required"),
  statusActive: Yup.boolean(),
  restrictionProducts: Yup.array().min(1, "At least one product must be selected").required("Required"),
  minSpend: Yup.number().min(1, "Minimum spend must be greater than 0").required("Minimum spend is required"),
  maxSpend: Yup.number().min(Yup.ref("minSpend"), "Maximum spend must be greater than minimum spend").required("Maximum spend is required"),
  usageLimit: Yup.number().integer().typeError("Usage limit must be a number").min(1, "Usage limit must be at least 1").required("Usage limit is required"),
  perCustomerLimit: Yup.number().integer().typeError("Per customer limit must be a number").min(1, "Per customer limit must be at least 1").required("Per customer limit is required"),
});
export const vendorSchema = Yup.object({
  name: Yup.string().trim().required("Name is required").min(2, "Name must be at least 2 characters").max(50, "Name cannot exceed 50 characters"),
  businessType: Yup.string().oneOf(["Physical", "Digital"], "Invalid Business Type").required("Business Type is required"),
  email: Yup.string().trim().email("Invalid email format").required("Email is required"),
  address: Yup.string().trim().required("Address is required").min(5, "Address must be at least 5 characters"),
  contactNumber: Yup.string().matches(/^\d{10}$/, "Contact number must be exactly 10 digits").required("Contact number is required"),
  password: Yup.string().min(6, "Password must be at least 6 characters").matches(/[A-Z]/, "Password must contain at least one uppercase letter").matches(/[a-z]/, "Password must contain at least one lowercase letter").matches(/\d/, "Password must contain at least one number").matches(/[@$!%*?&#]/, "Password must contain at least one special character (@$!%*?&#)").required("Password is required"),
  confirmPassword: Yup.string().oneOf([Yup.ref("password")], "Passwords must match").required("Confirm Password is required"),
});

export const editVendorSchema = vendorSchema.omit(["password", "confirmPassword"]);
