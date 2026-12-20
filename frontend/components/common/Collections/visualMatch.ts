import { imageSource, type Product } from "../../storefront/commerce.ts";

const side = 8;
const maxBytes = 6 * 1024 * 1024;

export function supportedPhoto({ type, size }: Pick<File, "type" | "size">) {
  return ["image/jpeg", "image/png", "image/webp"].includes(type) && size > 0 && size <= maxBytes;
}

// An 8×8 color layout gives the subject more weight than the background.
// No customer image, filename or vector crosses the network.
export function distance(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  if (a.length !== side * side * 4 || a.length !== b.length) throw new RangeError("Invalid image grid");
  let sum = 0;
  for (let n = 0; n < side * side; n++) {
    const x = n % side;
    const y = Math.floor(n / side);
    const weight = x >= 2 && x < 6 && y >= 2 && y < 6 ? 3 : 1;
    const i = n * 4;
    for (let c = i; c < i + 3; c++) sum += weight * (a[c] - b[c]) ** 2;
  }
  return sum;
}

function pixels(image: CanvasImageSource) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  context.fillStyle = "white";
  context.fillRect(0, 0, side, side);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, side, side);
  return context.getImageData(0, 0, side, side).data;
}

export async function readPhoto(file: File) {
  if (!supportedPhoto(file)) throw new Error("Unsupported photo");
  const bitmap = await createImageBitmap(file, { resizeHeight: side, resizeWidth: side, resizeQuality: "high" });
  try { return pixels(bitmap); }
  finally { bitmap.close(); }
}

function compare(src: string, target: Uint8ClampedArray, signal: AbortSignal) {
  return new Promise<number | null>(resolve => {
    const photo = new Image();
    photo.crossOrigin = "anonymous";
    photo.referrerPolicy = "no-referrer";
    function finish(value: number | null) {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      photo.onload = photo.onerror = null;
      photo.removeAttribute("src");
      resolve(value);
    }
    const cancel = () => finish(null);
    const timer = window.setTimeout(cancel, 6000);
    signal.addEventListener("abort", cancel, { once: true });
    photo.onerror = cancel;
    photo.onload = () => {
      try { finish(distance(target, pixels(photo))); }
      catch { cancel(); } // Some supplier images are not readable across origins.
    };
    photo.src = src;
  });
}

// Work on one bounded result page at a time. Never walk the catalog automatically.
export async function rankPhotos(items: readonly Product[], target: Uint8ClampedArray, signal: AbortSignal) {
  const scores = new Map<string, number>();
  const queue = items.values();
  async function worker() {
    while (!signal.aborted) {
      const row = queue.next();
      if (row.done) break;
      const src = imageSource(row.value.images?.[0]);
      if (src === imageSource(null)) continue;
      const score = await compare(src, target, signal);
      if (score !== null) scores.set(row.value.id, score);
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return scores;
}
