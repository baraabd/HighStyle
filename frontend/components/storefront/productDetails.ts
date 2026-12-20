import { availableUnits, discountedAmount, type Product } from "./commerce.ts";
import { discountedMinor } from "../../../API/shared/catalogMoney.ts";

// Product tags are published by the merchant. Treat them as display metadata,
// never as binding checkout, returns or payment instructions.
export function productFacts(tags: Product["tags"], language: string) {
  const values = new Map<string, string>();
  for (const tag of tags ?? []) {
    if (typeof tag !== "string" || tag.length > 420) continue;
    const match = /^(material|origin|returns|ar-model)(?:-(en|ar))?:(.+)$/i.exec(tag.trim());
    if (!match || !match[3].trim()) continue;
    values.set((match[1] + (match[2] ? "-" + match[2] : "")).toLowerCase(), match[3].trim());
  }
  function localized(key: string) {
    return values.get(key + "-" + language) ?? values.get(key) ?? values.get(key + "-en") ?? values.get(key + "-ar");
  }
  const asset = values.get("ar-model") ?? "";
  return {
    material: localized("material"), origin: localized("origin"), returns: localized("returns"),
    model: /^[a-z0-9][a-z0-9_-]{0,80}\.usdz$/i.test(asset) ? "/assets/models/" + asset : null,
  };
}

export function unitEstimate(product: Pick<Product, "price" | "discount">, quantity: number) {
  const amount = discountedMinor(product.price, product.discount ?? 0);
  return amount !== null && Number.isSafeInteger(quantity) && quantity > 0 && quantity <= 99
    ? amount * quantity / 100 : null;
}

type Comparison = Pick<Product, "id" | "__typename" | "price" | "discount" | "category" |
  "status" | "availableQuantity" | "sizes" | "colors" | "compatibility">;

export function nearestAlternative<T extends Comparison>(item: Comparison, candidates: readonly T[], size: string, color: string) {
  const target = discountedAmount(item);
  if (target === null || !item.category?.id) return null;
  let best: { item: T; difference: number } | null = null;
  for (const candidate of candidates) {
    if (!candidate || candidate.id === item.id || candidate.__typename !== item.__typename ||
        candidate.category?.id !== item.category.id || !availableUnits(candidate) ||
        (size && !candidate.sizes?.includes(size)) || (color && !candidate.colors?.includes(color))) continue;
    if (item.compatibility?.length && !item.compatibility.some(platform => candidate.compatibility?.includes(platform))) continue;
    const amount = discountedAmount(candidate);
    if (amount === null) continue;
    const difference = Math.abs(Math.round(amount * 100) - Math.round(target * 100));
    if (!best || difference < best.difference) best = { item: candidate, difference };
  }
  return best?.item ?? null;
}
