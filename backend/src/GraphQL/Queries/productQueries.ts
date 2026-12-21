import { gql } from "@apollo/client";

export type Listing = {
  id: string; title: string; SKU: string; price: number; status: string; images: string[] | null; createdAt: string | null;
  cjCountryCode?: string | null; cjVariantKey?: string | null; cjSyncedAt?: string | null;
  colors?: string[] | null; sizes?: string[] | null; category?: { name: string } | null;
  compatibility?: string[] | null; fileFormat?: string;
};
type ProductFields = Omit<Listing, "category" | "compatibility" | "fileFormat" | "colors" | "sizes" | "createdAt"> & {
  category: { id: string } | null; subcategory: { id: string } | null;
  manualText: string | null; warrantyMonths: number | null;
  discount: number | null; description: string | null; metaTitle: string | null; metaDescription: string | null; tags: string[] | null;
};
export type PhysicalProduct = ProductFields & {
  sizes: string[] | null; colors: string[] | null; stockQuantity: number;
  deliveryDays: number | null; rainproof: boolean | null;
};
export type DigitalProduct = ProductFields & {
  fileFormat: string; fileSize: string; version: string | null; compatibility: string[] | null; licenseType: string;
};

export const GET_PHYSICAL_PRODUCT = gql`
  query PhysicalProducts($pagination: PaginationInput, $status: ProductStatus) {
    listing: merchantPhysicalProducts(pagination: $pagination, status: $status) {
      products { id title SKU price colors sizes status images createdAt cjCountryCode category { name } }
      total
    }
  }
`;

export const GET_DIGITAL_PRODUCT = gql`
  query AdminDigitalProducts($pagination: PaginationInput, $status: ProductStatus) {
    listing: merchantDigitalProducts(pagination: $pagination, status: $status) {
      products { id title SKU price fileFormat compatibility status images createdAt }
      total
    }
  }
`;

export const COUPON_PRODUCTS = gql`
  query CouponProducts($pagination: PaginationInput!, $search: String) {
    merchantPhysicalProducts(pagination: $pagination, search: $search) { products { id title } total }
    merchantDigitalProducts(pagination: $pagination, search: $search) { products { id title } total }
  }
`;

export const PHYSICAL_PRODUCT_BY_ID = gql`
  query PhysicalProduct($physicalProductId: ID!) {
    physicalProduct: merchantPhysicalProduct(id: $physicalProductId) {
      id
      title
      description
      category { id }
      subcategory { id }
      SKU
      price
      discount
      stockQuantity
      cjCountryCode
      cjSyncedAt
      cjVariantKey
      deliveryDays
      rainproof
      metaTitle
      metaDescription
      colors
      sizes
      tags
      manualText
      warrantyMonths
      status
      images
    }
  }
`;

export const DIGITAL_PRODUCT_BY_ID = gql`
  query DigitalProduct($digitalProductId: ID!) {
    digitalProduct: merchantDigitalProduct(id: $digitalProductId) {
      id
      title
      description
      category { id }
      subcategory { id }
      SKU
      price
      discount
      licenseType
      fileFormat
      fileSize
      version
      compatibility
      tags
      manualText
      warrantyMonths
      metaTitle
      metaDescription
      status
      images
    }
  }
`;
