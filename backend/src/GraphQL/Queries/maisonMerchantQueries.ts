import { gql } from "@apollo/client";

export const GET_MERCHANT_PHYSICAL_PRODUCTS = gql`
  query MaisonMerchantProducts($pagination: PaginationInput, $search: String, $inStock: Boolean) {
    merchantPhysicalProducts(pagination: $pagination, search: $search, inStock: $inStock) {
      products { id title SKU price stockQuantity availableQuantity status images category { name } }
      currentPage totalPages total
    }
  }
`;
export const MERCHANT_AI_STATUS = gql`
  query MaisonMerchantAiStatus { merchantProductAiEnabled }
`;
export const SUGGEST_PHYSICAL_PRODUCT = gql`
  mutation MaisonSuggestProduct($input: MerchantProductSuggestionInput!, $image: Upload) {
    suggestPhysicalProduct(input: $input, image: $image) {
      title description metaTitle metaDescription colors tags
    }
  }
`;
