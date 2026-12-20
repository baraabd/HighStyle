/** Drafts travel only between the paired storefront and merchant windows. */
export const previewReady = "highstyle.preview.ready.v1";
export const previewUpdate = "highstyle.preview.product.v1";
export type PreviewLocale = "ar" | "en";

export function pairedOrigin(configured: string | undefined, current: string, port: 3000 | 3001) {
  const local = (url: URL) => url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  try {
    const source = new URL(current);
    if (!configured) {
      if (!local(source) || source.port !== String(port === 3000 ? 3001 : 3000)) return null;
      source.port = String(port);
      return source.origin;
    }
    const target = new URL(configured);
    if (target.origin !== configured || target.username || target.password) return null;
    if (target.protocol === "https:" || (local(source) && local(target) && target.port === String(port))) {
      return target.origin;
    }
    return null;
  } catch {
    return null;
  }
}

export type PreviewProduct = {
  id: string;
  SKU: string;
  title: string;
  description: string | null;
  price: number;
  discount: number;
  category: { id: string; name: string } | null;
  availableQuantity: number;
  status: "Available" | "Unavailable";
  images: string[];
  colors: string[];
  sizes: string[];
};

export function isPreviewProduct(value: unknown): value is PreviewProduct {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  const strings = (list: unknown) => Array.isArray(list) && list.every(entry => typeof entry === "string");
  return typeof data.id === "string" && typeof data.title === "string" && typeof data.SKU === "string" &&
    (data.description === null || typeof data.description === "string") &&
    typeof data.price === "number" && Number.isFinite(data.price) &&
    typeof data.discount === "number" && data.discount >= 0 && data.discount <= 100 &&
    Number.isSafeInteger(data.availableQuantity) &&
    (data.status === "Available" || data.status === "Unavailable") &&
    strings(data.images) && strings(data.sizes) && strings(data.colors) &&
    (data.category === null || (typeof data.category === "object" &&
      "id" in data.category && typeof data.category.id === "string" &&
      "name" in data.category && typeof data.category.name === "string"));
}
