import { legacySources } from "./schema";

// Extend only the archived public read contract. The original fixture stays
// immutable, including all merchant operations and product mutation inputs.
export function expectedCatalogSource(file: string): string {
  const source = legacySources[file];
  if (file !== "productTypeDef.js") return source;
  return source
    .replace(/(type (?:Physical|Digital)Product \{[^}]*?discount: Float)\b/g,
      "$1\n    averageRating: Float\n    reviewCount: Int!")
    .replace(/(\b(?:physical|digital)Products\([^)]*)\)/g,
      "$1, categoryId: ID, subcategoryId: ID, minPrice: Float, maxPrice: Float, minRating: Float, onSale: Boolean)")
    .replace("type Query {", `
      type CatalogCategory { id: ID! name: String! image: String }
      type CatalogCategoryPage {
        categories: [CatalogCategory!]!
        currentPage: Int!
        totalPages: Int!
        total: Int!
      }
      type Query {
        catalogCategories(digital: Boolean!, pagination: PaginationInput): CatalogCategoryPage!
    `);
}
