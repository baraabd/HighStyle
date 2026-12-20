import type { PageCopy } from "../../../API/shared/productPage";
import type { ProductStatus } from "../../../API/Domain/commerceContracts";
import { gql, type TypedDocumentNode } from "@apollo/client";

type Category = { id: string; name: string };
export type ProductKind = "physical" | "digital";
export type Product = {
  id: string;
  __typename: "PhysicalProduct" | "DigitalProduct";
  title: string;
  price: number;
  discount: number | null;
  status: ProductStatus;
  description: string | null;
  category: Category | null;
  subcategory?: Category | null;
  images: string[] | null;
  colors?: string[] | null;
  sizes?: string[] | null;
  availableQuantity?: number;
  SKU?: string;
  pageCopy?: PageCopy | null;
  metaDescription?: string | null;
  fileFormat?: string;
  fileSize?: string;
  version?: string | null;
  compatibility?: string[] | null;
};
export type Catalog = {
  products: Product[] | null;
  currentPage: number;
  totalPages: number;
  total: number;
};
export const GET_CATEGORY_PRODUCTS: TypedDocumentNode<{
  physicalProducts: Catalog | null;
  digitalProducts: Catalog | null;
}, {
  page: number;
  search: string;
  sort: "featured" | "priceLow" | "priceHigh";
}> = gql`
  query CategoryProducts($page: Int!, $search: String!, $sort: CatalogSort!) {
    physicalProducts(pagination: { page: $page, limit: 24 }, search: $search, sort: $sort) {
      products {
        id title description SKU price discount availableQuantity status colors sizes images
        category { id name }
        subcategory { id name }
      }
      currentPage totalPages total
    }
    digitalProducts(pagination: { page: $page, limit: 24 }, search: $search, sort: $sort) {
      products {
        id title description SKU price discount status images
        category { id name }
        subcategory { id name }
      }
      currentPage totalPages total
    }
  }
`;

// Both public lookups are nullable. One operation keeps a direct product link
// independent of its category and halves HTTP requests for the detail view.
export const PRODUCT_BY_ID: TypedDocumentNode<
  { physicalProduct: Product | null; digitalProduct: Product | null },
  { id: string }
> = gql`
  query StoreProduct($id: ID!) {
    physicalProduct(id: $id) {
      id title description SKU price discount availableQuantity status colors sizes images metaDescription
      pageCopy { titleAr titleEn storyAr storyEn }
      category { id name }
    }
    digitalProduct(id: $id) {
      id title description SKU price discount status images metaDescription
      fileFormat fileSize version compatibility
      category { id name }
    }
  }
`;
