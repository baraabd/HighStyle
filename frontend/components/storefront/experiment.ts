export const events = [
  "exposure", "navigation_ms", "paint_ms", "navigation_error", "display_change",
  "catalog_search", "catalog_result", "catalog_preview", "catalog_error",
  "product_view", "product_media", "product_compare", "product_add", "product_error",
  "cart_view", "cart_offer", "cart_sync", "cart_error",
  "checkout_start", "checkout_quote", "checkout_complete", "checkout_error",
  "account_view", "account_preference", "return_start", "return_complete",
  "notice_action", "account_error", "passkey_start", "passkey_success", "passkey_error",
] as const;

export type EventName = typeof events[number];
export type Cohort = "off" | "control" | "maison";
export type Theme = "system" | "light" | "dark";
export type Density = "regular" | "compact";
export type Display = { theme: Theme; density: Density };
export const defaults: Display = { theme: "system", density: "regular" };

export function parseDisplay(theme: string | null, density: string | null): Display {
  return {
    theme: theme === "light" || theme === "dark" ? theme : defaults.theme,
    density: density === "compact" ? density : defaults.density,
  };
}

// A single, stable, non-identifying bucket lets a rollout grow without moving early visitors back.
export function assignment(percent: string | undefined, storage: Pick<Storage, "getItem" | "setItem">, random: () => number): Cohort {
  if (!percent || !/^(?:[1-9]\d?|100)$/.test(percent)) return "off";
  if (percent === "100") return "maison";
  const key = "hs:maison:bucket:v1";
  try {
    let bucket = storage.getItem(key);
    if (!bucket || !/^(?:0|[1-9]\d?)$/.test(bucket)) {
      bucket = String(Math.floor(random() * 100));
      storage.setItem(key, bucket);
    }
    return Number(bucket) < Number(percent) ? "maison" : "control";
  } catch {
    // Refuse to re-randomise private sessions on every navigation.
    return "off";
  }
}

export function sample(cohort: Cohort, event: EventName, value = 1) {
  if (cohort === "off" || !events.includes(event) || !Number.isFinite(value) || value < 0) return null;
  return { cohort, event, value: Math.min(3_600_000, Math.round(value)) };
}
