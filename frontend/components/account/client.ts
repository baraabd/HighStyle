import type { Preferences, Purchases, Suggestion } from "../../../API/Domain/account";
import { validId } from "../storefront/checkoutRecovery";

type Action = { method: "PATCH" | "POST"; body: object };
async function accountRequest<T>(path: string, signal?: AbortSignal, action?: Action): Promise<T> {
  const result = await fetch(path, {
    method: action?.method ?? "GET",
    headers: {
      "X-HighStyle-Client": "storefront",
      ...(action ? { "Content-Type": "application/json" } : {}),
    },
    body: action ? JSON.stringify(action.body) : undefined,
    cache: "no-store", credentials: "same-origin", signal,
  });
  if (!result.ok) throw new Error("Account unavailable");
  return result.status === 204 ? undefined as T : result.json();
}

export function accountClient(id: string) {
  if (!validId(id)) throw new Error("Invalid account identifier");
  const base = "/api/account/" + id;
  return {
    settings: (signal: AbortSignal) => accountRequest<Preferences>(base + "/preferences", signal),
    change: (key: keyof Preferences, value: boolean) =>
      accountRequest<Preferences>(base + "/preferences", undefined, { method: "PATCH", body: { key, value } }),
    suggestions: (signal: AbortSignal) => accountRequest<Suggestion[]>(base + "/suggestions", signal),
    purchases: (signal: AbortSignal, order?: string, before?: string) => {
      const params = new URLSearchParams();
      if (validId(order)) params.set("order", order);
      else if (validId(before)) params.set("before", before);
      return accountRequest<Purchases>(base + "/purchases?" + params, signal);
    },
    received: (orderId: string) => accountRequest<void>(base + "/received", undefined, {
      method: "POST", body: { orderId },
    }),
    warranty: (orderId: string, lineId: string, date: string | null) =>
      accountRequest<void>(base + "/warranty", undefined, { method: "PATCH", body: { orderId, lineId, date } }),
  };
}

export type AccountClient = ReturnType<typeof accountClient>;
