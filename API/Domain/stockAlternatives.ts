import { availableQuantity } from "./inventory";

type Variant = { size?: string | null; color?: string | null };
type Line = Variant & { productId: unknown; quantity: number };
type Candidate = {
  _id: unknown; title: string; status: string; colors: string[]; sizes: string[];
  stockQuantity: number; reservedQuantity?: number;
};

export function rankAlternatives(line: Line, candidates: readonly Candidate[]) {
  if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) return [];
  return candidates.flatMap(item => {
    if (String(item._id) === String(line.productId) || item.status !== "Available" ||
        availableQuantity(item) < line.quantity || !item.title ||
        !Array.isArray(item.sizes) || !Array.isArray(item.colors)) return [];
    const size = line.size || null;
    if (size ? !item.sizes.includes(size) : item.sizes.length > 0) return [];
    const color = line.color && item.colors.includes(line.color) ? line.color : item.colors[0] ?? null;
    return [{ productId: String(item._id), title: item.title, size, color }];
  }).sort((a, b) => Number(b.color === line.color) - Number(a.color === line.color)
    || a.productId.localeCompare(b.productId)).slice(0, 3);
}
