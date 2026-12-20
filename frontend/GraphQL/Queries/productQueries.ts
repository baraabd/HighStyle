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
  averageRating?: number | null;
  reviewCount?: number;
  SKU?: string;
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
// Both public lookups are nullable. One operation keeps a direct product link
// independent of its category and halves HTTP requests for the detail view.
export const PRODUCT_BY_ID: TypedDocumentNode<
  { physicalProduct: Product | null; digitalProduct: Product | null },
  { id: string }
> = gql`
  query StoreProduct($id: ID!) {
    physicalProduct(id: $id) {
      id title description SKU price discount availableQuantity status colors sizes images metaDescription averageRating reviewCount
      category { id name }
    }
    digitalProduct(id: $id) {
      id title description SKU price discount status images metaDescription averageRating reviewCount
      fileFormat fileSize version compatibility
      category { id name }
    }
  }
`;
