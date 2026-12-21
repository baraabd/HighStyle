/** Prices use the storefront's USD catalog. Delivery is in calendar days from today. */
export type DiscoveryFilters = {
  cjCountryCode?: string;
  terms?: string[];
  colors?: string[];
  sizes?: string[];
  excluded?: string[];
  minPrice?: number;
  maxPrice?: number;
  below?: boolean;
  deliveryDays?: number;
  rainproof?: boolean;
};

export type Relaxation = "colors" | "sizes" | "minPrice" | "maxPrice" | "deliveryDays" | "rainproof";
