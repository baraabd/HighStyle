import { validId } from "../../components/storefront/checkoutRecovery.ts";

// Keep compatibility with the earlier saved product list. Only identifiers
// survive, so prices, stock and images always come from the live catalog.
const key = "jämföra";

export function readSelection(storage: Pick<Storage, "getItem">): string[] {
  try {
    const saved: unknown = JSON.parse(storage.getItem(key) ?? "[]");
    if (!Array.isArray(saved)) return [];
    const ids = new Set<string>();
    const entries: readonly unknown[] = saved;
    for (const value of entries) {
      const id = value && typeof value === "object" && "id" in value ? value.id : value;
      if (validId(id)) ids.add(id);
    }
    return [...ids];
  } catch { return []; }
}

export function saveSelection(storage: Pick<Storage, "setItem">, ids: readonly string[]): void {
  if (ids.some(id => !validId(id))) throw new TypeError("Invalid product reference");
  storage.setItem(key, JSON.stringify([...new Set(ids)]));
}
