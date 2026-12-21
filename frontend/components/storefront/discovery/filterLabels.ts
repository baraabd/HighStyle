import type { DiscoveryFilters, Relaxation } from "../../../../API/shared/discovery";
import type { CatalogHit } from "../../../GraphQL/Queries/discoveryQueries";
import { dispatchLabel, warehouse } from "../../dispatch/policy.ts";
import { formatMoney, type Locale } from "../commerce.ts";

type Field = Exclude<keyof DiscoveryFilters, "below">;
type Chip = { field: Field; label: string; value?: string };

export function daysLabel(days: number, locale: Locale) {
  if (days === 0) return locale === "ar" ? "اليوم" : "Today";
  return new Intl.NumberFormat(locale, { style: "unit", unit: "day", unitDisplay: "long" }).format(days);
}

export function filterChips(filters: DiscoveryFilters, locale: Locale) {
  const ar = locale === "ar";
  const chips: Chip[] = [];
  const list = (field: "terms" | "colors" | "sizes" | "excluded", prefix = "") => {
    for (const value of filters[field] ?? []) chips.push({ field, value, label: prefix + value });
  };
  list("terms");
  list("colors", ar ? "اللون " : "Colour ");
  list("sizes", ar ? "المقاس " : "Size ");
  list("excluded", ar ? "بدون " : "Without ");
  const { minPrice, maxPrice, below, rainproof, deliveryDays } = filters;
  const origin = warehouse(filters.cjCountryCode);
  if (origin) chips.push({ field: "cjCountryCode", label: dispatchLabel(origin, locale) });
  if (rainproof != null) chips.push({ field: "rainproof", label: rainproof ?
    (ar ? "مقاوم للمطر" : "Rainproof") : (ar ? "غير مقاوم للمطر" : "Not rainproof") });
  if (minPrice != null) chips.push({ field: "minPrice", label: (ar ? "من " : "From ") + formatMoney(minPrice, locale) });
  if (maxPrice != null) {
    const prefix = below ? (ar ? "أقل من " : "Under ") : (ar ? "حتى " : "Up to ");
    chips.push({ field: "maxPrice", label: prefix + formatMoney(maxPrice, locale) });
  }
  if (deliveryDays != null) chips.push({ field: "deliveryDays",
    label: (deliveryDays === 0 ? "" : ar ? "خلال " : "Within ") + daysLabel(deliveryDays, locale) });
  return chips;
}

export function removeChip(filters: DiscoveryFilters, { field, value }: Chip): DiscoveryFilters {
  const next = { ...filters };
  if (field === "maxPrice") delete next.below;
  if (field === "terms" || field === "colors" || field === "sizes" || field === "excluded") {
    const rest = filters[field]?.filter(item => item !== value);
    if (rest?.length) return { ...next, [field]: rest };
  }
  delete next[field];
  return next;
}

export function explain(hit: CatalogHit, filters: DiscoveryFilters, locale: Locale) {
  const ar = locale === "ar";
  const { product, missingTerms, relaxed } = hit;
  const messages: string[] = [];
  if (missingTerms.length) messages.push((ar ? "لم يطابق " : "No match for ") + missingTerms.join(" · "));
  const options = (values: string[] | null | undefined, fallback: string) => values?.length ? values.join(" / ") : fallback;
  const reason = (field: Relaxation) => {
    switch (field) {
      case "deliveryDays": {
        if (product.deliveryDays == null || filters.deliveryDays == null) return ar ? "موعد التوصيل غير محدد" : "Delivery estimate unavailable";
        const delta = product.deliveryDays - filters.deliveryDays;
        if (delta === 1) return ar ? "التوصيل بعد الموعد بيوم" : "Delivery one day later";
        if (delta === 2 && ar) return "التوصيل بعد الموعد بيومين";
        return ar ? "التوصيل بعد الموعد بـ " + daysLabel(delta, locale) : "Delivery " + daysLabel(delta, locale) + " later";
      }
      case "rainproof":
        if (product.rainproof == null) return ar ? "مقاومة المطر غير مؤكدة" : "Rain protection unconfirmed";
        return product.rainproof ? (ar ? "مقاوم للمطر" : "Rainproof") : (ar ? "غير مقاوم للمطر" : "Not rainproof");
      case "minPrice": return ar ? "أقل من الحد الأدنى للسعر" : "Below the minimum price";
      case "maxPrice": return ar ? "خارج الحد الأعلى للسعر" : "Outside the price limit";
      case "colors": return options(product.colors?.map(c => (ar ? "لون بديل " : "Also in ") + c), ar ? "اللون غير محدد" : "Colour unspecified");
      case "sizes": return options(product.sizes?.map(s => (ar ? "مقاس بديل " : "Size ") + s), ar ? "المقاس غير محدد" : "Size unspecified");
    }
  };
  return messages.concat(relaxed.map(reason));
}
