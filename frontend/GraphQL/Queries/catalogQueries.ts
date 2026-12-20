import { gql, type TypedDocumentNode } from "@apollo/client";
import type { Catalog, Product } from "./productQueries";
import type { CatalogState } from "../../components/catalog/catalogState";

type CatalogVariables = Omit<CatalogState, "kind"> & { subcategoryId?: string };
type CatalogDocument = TypedDocumentNode<{ results: Catalog | null }, CatalogVariables>;

// The two operations share a result shape. Static documents are checked against
// the executable schema by the API contract test.
const physical: CatalogDocument = gql`
  query StorePhysicalCatalog($page: Int!, $search: String, $sort: CatalogSort, $inStock: Boolean,
    $categoryId: ID, $subcategoryId: ID, $minPrice: Float, $maxPrice: Float, $minRating: Float, $onSale: Boolean) {
    results: physicalProducts(pagination: {page: $page, limit: 12}, search: $search, sort: $sort,
      categoryId: $categoryId, subcategoryId: $subcategoryId, minPrice: $minPrice, maxPrice: $maxPrice,
      minRating: $minRating, inStock: $inStock, onSale: $onSale) {
      products {
        id title description price discount availableQuantity status images colors sizes
        category { id name }
        averageRating reviewCount
      }
      currentPage totalPages total
    }
  }
`;
const digital: CatalogDocument = gql`
  query StoreDigitalCatalog($page: Int!, $search: String, $sort: CatalogSort, $inStock: Boolean,
    $categoryId: ID, $subcategoryId: ID, $minPrice: Float, $maxPrice: Float, $minRating: Float, $onSale: Boolean) {
    results: digitalProducts(pagination: {page: $page, limit: 12}, search: $search, sort: $sort,
      categoryId: $categoryId, subcategoryId: $subcategoryId, minPrice: $minPrice, maxPrice: $maxPrice,
      minRating: $minRating, inStock: $inStock, onSale: $onSale) {
      products {
        id title description price discount status images category { id name }
        averageRating reviewCount
      }
      currentPage totalPages total
    }
  }
`;
export const catalogDocuments = { physical, digital };

export type CatalogCategory = { id: string; name: string; image: string | null };
type Categories = { catalogCategories: { categories: CatalogCategory[]; currentPage: number; totalPages: number } };
export const CATALOG_CATEGORIES: TypedDocumentNode<Categories, { digital: boolean; page: number }> = gql`
  query CatalogCategories($digital: Boolean!, $page: Int!) {
    catalogCategories(digital: $digital, pagination: {page: $page, limit: 24}) {
      categories { id name image }
      currentPage totalPages
    }
  }
`;

export const SUBCATEGORY: TypedDocumentNode<{
  subcategory: { id: string; name: string; type: "Physical" | "Digital" } | null;
}, { id: string }> = gql`
  query StoreSubcategory($id: ID!) { subcategory(id: $id) { id name type } }
`;

type Match = Pick<Product, "id" | "title" | "images" | "price" | "discount" | "__typename">;
type Suggestions = { products: Match[]; total: number };
export const SEARCH_SUGGESTIONS: TypedDocumentNode<{
  physicalProducts: Suggestions | null;
  digitalProducts: Suggestions | null;
}, { search: string }> = gql`
  query CatalogSuggestions($search: String!) {
    physicalProducts(pagination: {page: 1, limit: 4}, search: $search) {
      products { id title price discount images __typename }
      total
    }
    digitalProducts(pagination: {page: 1, limit: 2}, search: $search) {
      products { id title price discount images __typename }
      total
    }
  }
`;
