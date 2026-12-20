import type { BagDraft, BagSnapshot } from "../../../API/shared/cartExperience.ts";

const id = /^[a-f0-9]{24}$/;
const key = (customer: string) => "highstyle:cart:v1:" + customer;

export function parseDraft(raw: string | null): BagDraft | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || !("cartId" in value) ||
        typeof value.cartId !== "string" || !id.test(value.cartId) || !("revision" in value) ||
        typeof value.revision !== "number" || !Number.isSafeInteger(value.revision) || value.revision < 0 ||
        !("changes" in value) || !Array.isArray(value.changes) || !value.changes.length || value.changes.length > 100) return null;
    const changes = new Map<string, number>();
    for (const change of value.changes as unknown[]) {
      if (!change || typeof change !== "object" || !("lineId" in change) || !("quantity" in change) ||
          typeof change.lineId !== "string" || !id.test(change.lineId) || typeof change.quantity !== "number" ||
          !Number.isInteger(change.quantity) || change.quantity < 0 || change.quantity > 99 || changes.has(change.lineId)) return null;
      changes.set(change.lineId, change.quantity);
    }
    return { cartId: value.cartId, revision: value.revision, changes: [...changes].map(([lineId, quantity]) => ({ lineId, quantity })) };
  } catch { return null; }
}

export function readDraft(customer: string) {
  try { return parseDraft(localStorage.getItem(key(customer))); }
  catch { return null; }
}

export function storeDraft(customer: string, previous: BagDraft | null, draft: BagDraft | null) {
  try {
    const name = key(customer);
    // Never overwrite or remove edits that a different tab has staged.
    if (JSON.stringify(readDraft(customer)) !== JSON.stringify(previous)) return false;
    if (draft) localStorage.setItem(name, JSON.stringify(draft));
    else localStorage.removeItem(name);
    return true;
  } catch { return false; }
}

export function editLine(cart: BagSnapshot, previous: BagDraft | null, lineId: string, quantity: number) {
  const changes = new Map(previous?.changes.map(change => [change.lineId, change.quantity]));
  if (cart.products.find(line => line._id === lineId)?.quantity === quantity) changes.delete(lineId);
  else changes.set(lineId, quantity);
  return changes.size ? {
    cartId: cart.id, revision: cart.revision, changes: [...changes].map(([id, count]) => ({ lineId: id, quantity: count })),
  } : null;
}

export function preview(cart: BagSnapshot | null | undefined, draft: BagDraft | null) {
  if (!cart || !draft || cart.id !== draft.cartId || cart.revision !== draft.revision) return cart;
  const changes = new Map(draft.changes.map(change => [change.lineId, change.quantity]));
  const products = cart.products.flatMap(item => {
    const quantity = changes.get(item._id) ?? item.quantity;
    return quantity ? [{ ...item, quantity, totalAmount: Math.round(item.price * 100) * quantity / 100 }] : [];
  });
  const totalAmount = products.reduce((sum, item) => sum + Math.round(item.totalAmount * 100), 0) / 100;
  return { ...cart, products, totalAmount, offer: null, quoteKey: null };
}

export function deliveryGroups<T extends { _id: string }>(lines: T[], enhanced: boolean) {
  const groups = new Map<number | null, T[]>();
  for (const line of lines) {
    const group = enhanced && "fulfillmentGroup" in line && typeof line.fulfillmentGroup === "number" ? line.fulfillmentGroup : null;
    const items = groups.get(group) ?? [];
    items.push(line);
    groups.set(group, items);
  }
  return [...groups].map(([group, products]) => ({ group, products }));
}
