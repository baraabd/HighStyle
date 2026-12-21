import { discountedMinor } from "../../../API/shared/catalogMoney.ts";
import { availableUnits, type Product } from "../storefront/commerce.ts";

// USD storefront estimates only. The order and payment APIs never receive these values.
const thresholds = [
  { id: "shipping", thresholdMinor: 10_000 },
  { id: "gift", thresholdMinor: 20_000 },
  { id: "discount", thresholdMinor: 30_000 },
] as const;
export const discountPercent = 5;
const standardFeeMinor = 800;
const delivery = [
  { method: "home", baseMinor: standardFeeMinor, minDays: 3, maxDays: 5 },
  { method: "pickup", baseMinor: 400, minDays: 2, maxDays: 4 },
  { method: "express", baseMinor: 1800, minDays: 1, maxDays: 2 },
] as const;

export type DeliveryMethod = typeof delivery[number]["method"];
export type Incentive = typeof thresholds[number]["id"];
export type CartEstimate = ReturnType<typeof estimateCart>;

/** Enter with the cart's server-priced USD total. Compare and add integer cents only. */
export function estimateCart(subtotal: number, method: DeliveryMethod, hasPhysical: boolean) {
  const subtotalMinor = discountedMinor(subtotal) ?? 0;
  const milestones = thresholds
    .filter(({ id }) => hasPhysical || id === "discount")
    .map(({ id, thresholdMinor }) => ({ id, thresholdMinor, unlocked: subtotalMinor >= thresholdMinor }));
  const next = milestones.find(step => !step.unlocked) ?? null;
  const remainingMinor = next ? next.thresholdMinor - subtotalMinor : 0;
  const progress = Math.min(100, subtotalMinor * 100 / thresholds[thresholds.length - 1].thresholdMinor);

  const unlocked = (id: Incentive) => milestones.some(step => step.id === id && step.unlocked);
  const discountMinor = unlocked("discount")
    ? subtotalMinor - (discountedMinor(subtotal, discountPercent) ?? subtotalMinor)
    : 0;
  // The standard delivery allowance covers pickup too, leaving just the express surcharge.
  const allowance = unlocked("shipping") ? standardFeeMinor : 0;
  const options = hasPhysical ? delivery.map(({ method, baseMinor, minDays, maxDays }) => ({
    method, minDays, maxDays, feeMinor: Math.max(0, baseMinor - allowance),
  })) : [];
  const shippingMinor = options.find(option => option.method === method)?.feeMinor ?? 0;
  const totalMinor = subtotalMinor + shippingMinor - discountMinor;
  return { subtotalMinor, shippingMinor, discountMinor, totalMinor, options, milestones, next, remainingMinor, progress };
}

type CartSelection = { ProductID: string; categoryId?: string | null };
type Suggestion = { product: Product; priceMinor: number; requiresOptions: boolean };
const accessory = /accessor(?:ies|y)|accessoires|accessoarer|accesorios|acessórios|[أإا]كسسوارات|handbags|حقائب/iu;

/** Find one item that reaches the next threshold after its catalog discount. */
export function suggestComplement(products: readonly Product[], items: readonly CartSelection[], remainingMinor: number): Suggestion | null {
  if (!items.length || items.length >= 100 || !Number.isSafeInteger(remainingMinor) || remainingMinor <= 0) return null;
  const inCart = new Set(items.map(item => item.ProductID));
  const categories = new Set(items.map(item => item.categoryId).filter(Boolean));
  const subcategories = new Set<string>();
  for (const product of products) {
    if (!inCart.has(product.id)) continue;
    if (product.category) categories.add(product.category.id);
    if (product.subcategory) subcategories.add(product.subcategory.id);
  }

  // A coordinating accessory or another subcategory beats a near-duplicate garment.
  function relevance(product: Product) {
    if (accessory.test(product.category?.name ?? "") || accessory.test(product.subcategory?.name ?? "")) return 0;
    if (!product.category || !categories.has(product.category.id)) return 3;
    return product.subcategory && subcategories.has(product.subcategory.id) ? 2 : 1;
  }

  let best: Suggestion | null = null;
  let bestRank = Infinity;
  for (const product of products) {
    if (product.__typename !== "PhysicalProduct" || product.cjCountryCode || inCart.has(product.id) || !availableUnits(product)) continue;
    const priceMinor = discountedMinor(product.price, product.discount ?? 0);
    if (priceMinor === null || priceMinor < remainingMinor) continue;
    const rank = relevance(product);
    const requiresOptions = Boolean(product.colors?.length || product.sizes?.length);
    if (best) {
      const difference = rank - bestRank || priceMinor - best.priceMinor
        || Number(requiresOptions) - Number(best.requiresOptions)
        || product.id.localeCompare(best.product.id);
      if (difference >= 0) continue;
    }
    best = { product, priceMinor, requiresOptions };
    bestRank = rank;
  }
  return best;
}
