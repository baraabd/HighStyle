import { companyId, refId, type Identity } from "../../Security/access";
import { purchaseManual, purchaseWallet } from "../../Services/purchaseWallet";

type Product = { company?: unknown; manualText?: string | null };
type PurchaseArgs = { orderId: string };

// Public catalog queries share these product types with merchant editors.
// Customer downloads use the purchased line snapshot, never this live text.
function manualText(product: Product, _: unknown, identity: Identity) {
  if (identity?.principalType !== "staff" || !product.company) return null;
  return String(refId(product.company)) === companyId(identity) ? product.manualText ?? null : null;
}

export = {
  PhysicalProduct: { manualText },
  DigitalProduct: { manualText },
  Query: {
    purchaseWallet: (_: unknown, { orderId }: PurchaseArgs, identity: Identity) =>
      purchaseWallet(identity, orderId),
    purchaseManual: (_: unknown, { orderId, lineId }: PurchaseArgs & { lineId: string }, identity: Identity) =>
      purchaseManual(identity, orderId, lineId),
  },
};
