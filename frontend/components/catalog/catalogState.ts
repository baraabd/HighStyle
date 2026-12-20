import type { ProductKind } from "../../GraphQL/Queries/productQueries";
import { validId } from "../storefront/checkoutRecovery.ts";

export const sortKeys = ["featured", "priceLow", "priceHigh", "name"] as const;
export type CatalogSort = typeof sortKeys[number];
export type Filters = {
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  inStock: boolean;
  onSale: boolean;
};
export type CatalogState = Filters & {
  categoryId?: string;
  kind: ProductKind;
  search: string;
  sort: CatalogSort;
  page: number;
};
export const initialCatalog: CatalogState = {
  kind: "physical", search: "", page: 1, sort: "featured", inStock: false, onSale: false,
};
type Params = Record<string, string | string[] | undefined>;

export function parsePrice(raw: string): number | undefined | null {
  const value = raw.trim()
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x6f0))
    .replace(/[,٫]/, ".");
  if (!value) return undefined;
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value) || Number(value) > 1_000_000) return null;
  return Number(value);
}

export function priceRange(from: string, to: string) {
  const minPrice = parsePrice(from);
  const maxPrice = parsePrice(to);
  if (minPrice === null || maxPrice === null) return { error: "invalidPrice" } as const;
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) return { error: "invalidRange" } as const;
  return { minPrice, maxPrice } as const;
}

export function readCatalog(params: Params): CatalogState {
  const one = (key: string) => typeof params[key] === "string" ? params[key] : "";
  const prices = priceRange(one("min"), one("max"));
  const rating = one("rating");
  const page = /^\d+$/.test(one("page")) ? Number(one("page")) : 1;
  return {
    ...("error" in prices ? {} : prices),
    minRating: /^[1-5]$/.test(rating) ? Number(rating) : undefined,
    search: one("q").trim().slice(0, 120),
    categoryId: validId(params.category) ? params.category : undefined,
    page: Number.isInteger(page) && page > 0 && page <= 2147483647 ? page : 1,
    kind: one("kind") === "digital" ? "digital" : "physical",
    sort: sortKeys.find(key => key === params.sort) ?? "featured",
    inStock: one("stock") === "1",
    onSale: one("sale") === "1",
  };
}

// A single canonical URL for back/forward navigation and shareable searches.
export function catalogParams(state: CatalogState) {
  const result: Record<string, string> = {};
  if (state.search) result.q = state.search;
  if (state.categoryId) result.category = state.categoryId;
  if (state.kind !== "physical") result.kind = state.kind;
  if (state.sort !== "featured") result.sort = state.sort;
  if (state.page > 1) result.page = String(state.page);
  if (state.minPrice !== undefined) result.min = String(state.minPrice);
  if (state.maxPrice !== undefined) result.max = String(state.maxPrice);
  if (state.minRating) result.rating = String(state.minRating);
  if (state.inStock) result.stock = "1";
  if (state.onSale) result.sale = "1";
  return result;
}

export function updateCatalog(current: CatalogState, change: Partial<CatalogState>): CatalogState {
  const next = { ...current, page: 1, ...change };
  if (next.kind !== current.kind) next.categoryId = undefined;
  return next;
}
