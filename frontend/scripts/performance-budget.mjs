import { readFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

export const CRITICAL_ROUTES = Object.freeze(["/[lng]", "/[lng]/product-details/[id]", "/[lng]/page/account/cart"]);
export const GZIP_LIMITS = Object.freeze({
  sharedJS: 210000,
  routeJS: 260000,
  routeCSS: 165000,
  routeTotal: 400000
});

/** Measure transfer-sized bundled assets without counting shared chunks twice. */
export function measureBundles(manifest, gzippedFileBytes, limits = GZIP_LIMITS) {
  if (!manifest || typeof manifest.pages !== "object" || !Array.isArray(manifest.pages["/_app"])) {
    throw new Error("Missing Next.js application manifest; run the production build first");
  }
  const unique = paths => [...new Set(paths)].filter(path => typeof path === "string" && /\.(js|css)$/.test(path));
  const calculate = files => {
    let js = 0, css = 0;
    for (const file of unique(files)) {
      const amount = gzippedFileBytes(file);
      if (!Number.isSafeInteger(amount) || amount < 0) throw new Error("Invalid bundle weight");
      if (file.endsWith(".js")) js += amount;
      else css += amount;
    }
    return { js, css, total: js + css };
  };
  const shared = calculate(manifest.pages["/_app"]);
  if (!shared.js || shared.js > limits.sharedJS) throw new Error("Shared storefront JavaScript exceeds gzip budget");
  const routes = CRITICAL_ROUTES.map(route => {
    const list = manifest.pages[route];
    if (!Array.isArray(list) || !list.length) throw new Error("Missing critical commerce route: " + route);
    const weights = calculate([...manifest.pages["/_app"], ...list]);
    if (weights.js > limits.routeJS || weights.css > limits.routeCSS || weights.total > limits.routeTotal) {
      throw new Error("Storefront gzip performance budget exceeded on " + route);
    }
    return { route, ...weights };
  });
  return { sharedJS: shared.js, routes };
}

const main = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (main) {
  const manifestPath = resolve(process.argv[2] || fileURLToPath(new URL("../.next/build-manifest.json", import.meta.url)));
  const root = dirname(manifestPath);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const cache = new Map();
  const gzipSize = asset => {
    if (asset.includes("..") || asset.startsWith("/") || asset.includes("\\")) throw new Error("Invalid bundle asset path");
    if (!cache.has(asset)) cache.set(asset, gzipSync(readFileSync(join(root, asset))).byteLength);
    return cache.get(asset);
  };
  const report = measureBundles(manifest, gzipSize);
  console.log("Storefront gzip budget PASS", JSON.stringify(report));
}
