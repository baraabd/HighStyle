import type { MerchantListing } from "@/GraphQL/Queries/maisonMerchantQueries";
import type { Staff } from "@/GraphQL/Queries/userQueries";

type Merchant = Pick<Staff, "id" | "company" | "permissions">;

export function merchantAccess(staff: Merchant | null | undefined) {
  const permissions = staff?.id && staff.company ? staff.permissions : null;
  const has = (name: string) => permissions?.some(p => p.module === "Products" && p.name === name) ?? false;
  const canAdd = has("Add Products");
  const canEdit = has("Edit Products");
  return { canAdd, canEdit, canView: canAdd || canEdit || has("Delete Products") };
}

type Inventory = Pick<MerchantListing, "status" | "stockQuantity" | "availableQuantity">;

export function availableUnits({ status, stockQuantity, availableQuantity }: Inventory) {
  if (status !== "Available" || !Number.isSafeInteger(availableQuantity) || !Number.isSafeInteger(stockQuantity)) return 0;
  return Math.max(0, Math.min(stockQuantity, availableQuantity));
}
