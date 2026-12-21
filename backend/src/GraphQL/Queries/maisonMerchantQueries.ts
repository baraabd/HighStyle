import { gql, type TypedDocumentNode } from "@apollo/client";
import type { Listing, PhysicalProduct } from "./productQueries";

export type MerchantListing = Pick<Listing, "id" | "title" | "SKU" | "price" | "status" | "images" | "category" | "cjCountryCode" | "cjSyncedAt">
  & Pick<PhysicalProduct, "stockQuantity"> & { availableQuantity: number };
type Catalog = {
  merchantPhysicalProducts: {
    products: (MerchantListing | null)[] | null;
    currentPage: number;
    totalPages: number;
    total: number;
  };
};
type Filters = { pagination: { page: number; limit: number }; search: string | null; inStock: boolean };

export const GET_MERCHANT_PHYSICAL_PRODUCTS: TypedDocumentNode<Catalog, Filters> = gql`
  query MaisonMerchantProducts($pagination: PaginationInput, $search: String, $inStock: Boolean) {
    merchantPhysicalProducts(pagination: $pagination, search: $search, inStock: $inStock) {
      products { id title SKU price stockQuantity availableQuantity status images cjCountryCode cjSyncedAt category { name } }
      currentPage totalPages total
    }
  }
`;
export const MERCHANT_AI_STATUS: TypedDocumentNode<{ merchantProductAiEnabled: boolean }, Record<string, never>> = gql`
  query MaisonMerchantAiStatus { merchantProductAiEnabled }
`;
export const SUGGEST_PHYSICAL_PRODUCT = gql`
  mutation MaisonSuggestProduct($input: MerchantProductSuggestionInput!, $image: Upload) {
    suggestPhysicalProduct(input: $input, image: $image) {
      title description metaTitle metaDescription colors tags
    }
  }
`;
