import { gql } from "graphql-tag";

export = gql`
  extend type PhysicalProduct {
    deliveryDays: Int
    rainproof: Boolean
  }
  extend input PhysicalProductInput {
    deliveryDays: Int
    rainproof: Boolean
  }
  extend input UpdatePhysicalProductInput {
    deliveryDays: Int
    rainproof: Boolean
  }

  input DiscoveryFilters {
    terms: [String!]
    colors: [String!]
    sizes: [String!]
    excluded: [String!]
    minPrice: Float
    maxPrice: Float
    below: Boolean
    deliveryDays: Int
    rainproof: Boolean
  }
  enum Relaxation { colors sizes minPrice maxPrice deliveryDays rainproof }
  union DiscoveryProduct = PhysicalProduct | DigitalProduct
  type CatalogHit {
    product: DiscoveryProduct!
    relaxed: [Relaxation!]!
    missingTerms: [String!]!
    repurchaseRate: Int
  }
  type DiscoveryPage {
    hits: [CatalogHit!]!
    currentPage: Int!
    totalPages: Int!
    total: Int!
  }
  extend type Query {
    discoverCatalog(kind: ItemType!, filters: DiscoveryFilters!, subcategoryId: ID, pagination: PaginationInput!, sort: CatalogSort, inStock: Boolean): DiscoveryPage!
  }
`;
