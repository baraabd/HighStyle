import type { DiscoveryFilters, Relaxation } from "../../../API/shared/discovery";
import { gql, type TypedDocumentNode } from "@apollo/client";
import type { Product } from "./productQueries";

export type CatalogHit = {
  product: Product;
  relaxed: Relaxation[];
  missingTerms: string[];
  repurchaseRate: number | null;
};

type DiscoveryPage = {
  hits: CatalogHit[];
  currentPage: number;
  totalPages: number;
  total: number;
};

type Variables = {
  kind: "Physical" | "Digital";
  filters: DiscoveryFilters;
  page: number;
  subcategoryId?: string;
  sort: string;
  inStock: boolean;
};

export const DISCOVER_CATALOG: TypedDocumentNode<{ discoverCatalog: DiscoveryPage }, Variables> = gql`
  query DiscoverCatalog($kind: ItemType!, $page: Int!, $filters: DiscoveryFilters!, $subcategoryId: ID, $sort: CatalogSort!, $inStock: Boolean!) {
    discoverCatalog(kind: $kind, pagination: {page: $page, limit: 12}, filters: $filters,
      subcategoryId: $subcategoryId, sort: $sort, inStock: $inStock) {
      currentPage totalPages total
      hits {
        relaxed missingTerms repurchaseRate
        product {
          __typename
          ... on PhysicalProduct {
            id title description SKU price discount availableQuantity status colors sizes images
            deliveryDays rainproof cjCountryCode category { id name }
          }
          ... on DigitalProduct {
            id title description SKU price discount status images category { id name }
            fileFormat fileSize version compatibility
          }
        }
      }
    }
  }
`;

export const DISCOVERY_CATEGORY: TypedDocumentNode<{
  subcategory: { id: string; name: string; type: "Physical" | "Digital" } | null;
}, { id: string }> = gql`
  query DiscoveryCategory($id: ID!) { subcategory(id: $id) { id name type } }
`;
