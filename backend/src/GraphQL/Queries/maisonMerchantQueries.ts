import { gql } from "@apollo/client";
export const GET_MERCHANT_PHYSICAL_PRODUCTS = gql`
  query MerchantPhysicalProducts($pagination: PaginationInput, $search: String) {
    merchantPhysicalProducts(pagination: $pagination, search: $search) {
      products {
        id
        title
        SKU
        price
        stockQuantity
        status
        category { name }
      }
      currentPage
      totalPages
      total
    }
  }
`;
