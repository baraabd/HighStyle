import { gql } from "graphql-tag";

const productTypeDef = gql`

  type PhysicalProduct {
    id: ID!
    title: String!
    description: String
    category: Category
    subcategory: Subcategory
    SKU: String!
    price: Float!
    discount: Float
    averageRating: Float
    reviewCount: Int!
    stockQuantity: Int!
    availableQuantity: Int!
    metaTitle: String
    metaDescription: String
    colors: [String]
    sizes: [String]
    tags: [String]
    status: ProductStatus!
    images: [String]
    createdAt: String
    updatedAt: String
  }

  type PhysicalProductPagination {
    products: [PhysicalProduct]
    currentPage: Int!
    totalPages: Int!
    total: Int!
  }

  input PhysicalProductInput {
    title: String!
    description: String!
    category: ID!
    subcategory: ID!
    SKU: String!
    price: Float!
    discount: Float!
    stockQuantity: Int!
    metaTitle: String!
    metaDescription: String!
    colors: [String]!
    sizes: [String]!
    tags: [String]!
    status: ProductStatus!
  }

  input UpdatePhysicalProductInput {
    title: String
    description: String
    SKU: String
    price: Float
    discount: Float
    category: ID!
    subcategory: ID!
    stockQuantity: Int
    metaTitle: String
    metaDescription: String
    colors: [String]
    sizes: [String]
    tags: [String]
    status: ProductStatus
  }

  type DigitalProduct {
    id: ID!
    title: String!
    description: String
    category: Category
    subcategory: Subcategory
    SKU: String!
    price: Float!
    discount: Float
    averageRating: Float
    reviewCount: Int!
    licenseType: LicenseType!
    fileFormat: String!
    fileSize: String!
    version: String
    compatibility: [String]
    tags: [String]
    metaTitle: String
    metaDescription: String
    status: ProductStatus!
    images: [String]
    createdAt: String
    updatedAt: String
  }

  type DigitalProductPagination {
    products: [DigitalProduct]
    currentPage: Int!
    totalPages: Int!
    total: Int!
  }

  input DigitalProductInput {
    title: String!
    description: String
    category: ID!
    subcategory: ID!
    SKU: String!
    price: Float!
    discount: Float
    licenseType: LicenseType!
    fileFormat: String!
    fileSize: String!
    version: String
    compatibility: [String]
    tags: [String]!
    metaTitle: String!
    metaDescription: String!
    status: ProductStatus!
  }

  input UpdateDigitalProductInput {
    title: String
    description: String
    SKU: String
    price: Float
    discount: Float
    licenseType: LicenseType
    category: ID!
    subcategory: ID!
    fileFormat: String
    fileSize: String
    version: String
    compatibility: [String]
    tags: [String]
    metaTitle: String
    metaDescription: String
    status: ProductStatus
  }

  input MerchantProductSuggestionInput {
    notes: String!
    language: String!
    consent: Boolean!
  }
  type MerchantProductSuggestion {
    title: String!
    description: String!
    metaTitle: String!
    metaDescription: String!
    colors: [String!]!
    tags: [String!]!
  }

  type CatalogCategory {
    id: ID!
    name: String!
    image: String
  }

  type CatalogCategoryPage {
    categories: [CatalogCategory!]!
    currentPage: Int!
    totalPages: Int!
    total: Int!
  }

  type Query {
    catalogCategories(digital: Boolean!, pagination: PaginationInput): CatalogCategoryPage!
    merchantPhysicalProducts(pagination: PaginationInput, search: String, sort: CatalogSort, inStock: Boolean, status: ProductStatus): PhysicalProductPagination!
    merchantDigitalProducts(pagination: PaginationInput, search: String, sort: CatalogSort, inStock: Boolean, status: ProductStatus): DigitalProductPagination!
    merchantPhysicalProduct(id: ID!): PhysicalProduct
    merchantDigitalProduct(id: ID!): DigitalProduct
    merchantProductAiEnabled: Boolean!
    physicalProduct(id: ID!): PhysicalProduct
    physicalProducts(pagination: PaginationInput, search: String, sort: CatalogSort, inStock: Boolean, categoryId: ID, subcategoryId: ID, minPrice: Float, maxPrice: Float, minRating: Float, onSale: Boolean): PhysicalProductPagination
    digitalProduct(id: ID!): DigitalProduct
    digitalProducts(pagination: PaginationInput, search: String, sort: CatalogSort, inStock: Boolean, categoryId: ID, subcategoryId: ID, minPrice: Float, maxPrice: Float, minRating: Float, onSale: Boolean): DigitalProductPagination
  }

  enum CatalogSort {
    featured
    priceLow
    priceHigh
    name
  }

  type Mutation {
    suggestPhysicalProduct(input: MerchantProductSuggestionInput!, image: Upload): MerchantProductSuggestion!
    createPhysicalProduct(
      input: PhysicalProductInput
      images: [Upload]
    ): PhysicalProduct
    updatePhysicalProduct(
      id: ID!
      input: UpdatePhysicalProductInput
      images: [Upload]
      deleteImages: [String]
    ): PhysicalProduct
    deletePhysicalProduct(id: ID!): Boolean

    createDigitalProduct(
      input: DigitalProductInput
      images: [Upload]
    ): DigitalProduct
    updateDigitalProduct(
      id: ID!
      input: UpdateDigitalProductInput
      images: [Upload]
      deleteImages: [String]
    ): DigitalProduct
    deleteDigitalProduct(id: ID!): Boolean
  }
`;

export = productTypeDef;
