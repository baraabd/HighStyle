import { imageSource } from "./commerce.ts";

export function cardPhotos(images: readonly string[] | null) {
  const fallback = imageSource(null);
  const sources = new Set((images ?? []).map(path => imageSource(path)));
  sources.delete(fallback);
  return sources.size ? Array.from(sources) : [fallback];
}

// A catalog refresh can remove a previously selected size or color.
export function resolveChoice(options: readonly string[], selected: string) {
  if (!options.length) return "";
  if (options.length === 1) return options[0];
  return options.includes(selected) ? selected : null;
}

export function visibleRating(average?: number | null, count?: number) {
  if (average == null || !Number.isFinite(average) || average < 1 || average > 5) return null;
  if (count == null || !Number.isSafeInteger(count) || count < 1) return null;
  return { average, count };
}
