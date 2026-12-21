import { availableQuantity } from "./inventory";

type Purchase = {
  exchange?: unknown;
  cjCompanyId?: unknown;
  bgOrderId?: number | null;
  orderStatus: string;
  deliveredAt?: Date | null;
  paymentStatus: string;
  inventoryStatus: string;
  paymentIntentId?: string | null;
  amountMinor?: number | null;
  refundedAmountMinor: number;
  disputedAt?: Date | null;
  shippingAddress?: Partial<Record<"street" | "city" | "country" | "postalCode" | "state", string | null>> | null;
};
type Item = {
  productType?: string | null;
  quantity: number;
  unitAmountMinor?: number | null;
  size?: string | null;
  color?: string | null;
};
type Product = {
  status: string;
  bgProductId?: number | null;
  stockQuantity: number;
  reservedQuantity: number;
  sizes?: readonly string[] | null;
  colors?: readonly string[] | null;
  tags?: readonly string[] | null;
};

export function returnDeadline(deliveredAt: Date) {
  return new Date(deliveredAt.getTime() + 14 * 86_400_000);
}

const excluded = new Set(["consumable", "non-returnable", "final-sale", "no-exchange"]);
const positive = (value?: number | null) => value != null && Number.isSafeInteger(value) && value > 0;
const validChoices = (choices: readonly string[]) =>
  [...new Set(choices.filter(value => typeof value === "string" && value.trim() && value.length <= 100))];

export function exchangePolicy(order: Purchase, item: Item, product: Product | undefined, now: Date) {
  const delivered = order.deliveredAt;
  const deadline = delivered && Number.isFinite(delivered.getTime()) ? returnDeadline(delivered) : null;
  const decline = (reason: string) => ({ eligible: false, reason, deadline, sizes: [], colors: [] });
  if (order.exchange) return decline("REPLACEMENT");
  if (order.bgOrderId != null || order.cjCompanyId != null) return decline("SUPPLIER");
  if (order.paymentStatus !== "PAID" || order.disputedAt || !order.paymentIntentId || order.refundedAmountMinor !== 0 ||
      !positive(order.amountMinor) || order.inventoryStatus !== "COMMITTED") {
    return decline("PAYMENT");
  }
  const address = order.shippingAddress;
  if (!delivered || !deadline || delivered > now || !["DELIVERED", "COMPLETED"].includes(order.orderStatus) ||
      ![address?.street, address?.city, address?.postalCode, address?.country, address?.state].every(value => value?.trim())) {
    return decline("DELIVERY");
  }
  if (!(deadline > now)) return decline("EXPIRED");
  if (item.productType !== "PHYSICAL" || !positive(item.quantity) || !positive(item.unitAmountMinor) ||
      !product || product.status !== "Available" || product.bgProductId != null ||
      product.tags?.some(tag => typeof tag !== "string" || excluded.has(tag.trim().toLowerCase()))) return decline("PRODUCT");
  if (availableQuantity(product) < 1) return decline("STOCK");
  const sizes = validChoices(product.sizes ?? []);
  const colors = validChoices(product.colors ?? []);
  if (!sizes.some(size => size !== item.size) && !colors.some(color => color !== item.color)) return decline("NO_VARIANT");
  return { eligible: true, reason: null, sizes, colors, deadline };
}

export function acceptsVariant(
  offer: ReturnType<typeof exchangePolicy>,
  item: Item,
  requested: { size: string; color: string },
) {
  const valid = (value: string, choices: readonly string[]) => choices.length ? choices.includes(value) : value === "";
  return offer.eligible &&
    valid(requested.size, offer.sizes) && valid(requested.color, offer.colors) &&
    (requested.size !== (item.size ?? "") || requested.color !== (item.color ?? ""));
}
