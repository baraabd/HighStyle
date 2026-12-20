export type StockVariant = { title: string; size: string | null; color: string | null };
export type StockLine = StockVariant & {
  orderId: string;
  lineId: string;
  quantity: number;
  reported: boolean;
  requestedProductId: string | null;
  requestedTitle: string | null;
  alternatives: (StockVariant & { productId: string })[];
};

export function variantName(item: StockVariant) {
  return [item.title, item.size, item.color].filter(Boolean).join(" · ");
}
