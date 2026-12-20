import { randomBytes } from "node:crypto";
import { parseEnv } from "node:util";
const DEMO_EMAIL = "admin@highstyle.test";
const DEMO_COMPANY = "HighStyle Maison Local Demo";
const DEMO_MARKER = "highstyle-maison-local-demo-v1";
const PREFIX = "HS-DEMO-2027-";
const IMAGE_IDS = Array.from({length:40}, (_, i) => i + 1).filter(n => n !== 21 && n !== 31);
const groups: [string, string, number, string[]][] = [
  ["Women / نساء", "Dresses / فساتين", 75, ["فستان سهرة | Evening dress", "فستان ميدي | Midi dress", "فستان طويل | Maxi dress", "فستان كلاسيكي | Classic dress", "فستان يومي | Day dress"]],
  ["Women / نساء", "Tops / بلوزات", 32, ["بلوزة كلاسيكية | Classic blouse", "قميص نسائي | Women's shirt", "توب ناعم | Soft top", "بلوزة بأزرار | Button blouse", "بلوزة عصرية | Modern blouse"]],
  ["Women / نساء", "Skirts & trousers / تنانير وبناطيل", 45, ["تنورة ميدي | Midi skirt", "بنطال واسع | Wide-leg trousers", "تنورة طويلة | Long skirt", "بنطال كلاسيكي | Classic trousers", "تنورة مستقيمة | Straight skirt"]],
  ["Women / نساء", "Jackets / جاكيتات", 86, ["بليزر كلاسيكي | Classic blazer", "جاكيت قصير | Cropped jacket", "معطف نسائي | Women's coat", "بليزر طويل | Long blazer", "جاكيت يومي | Day jacket"]],
  ["Women / نساء", "Knitwear / تريكو", 38, ["كنزة خفيفة | Light knit", "كارديغان | Cardigan", "كنزة برقبة دائرية | Crew-neck knit", "كنزة بياقة | Collared knit", "تريكو يومي | Everyday knit"]],
  ["Men / رجال", "Shirts / قمصان", 34, ["قميص رسمي | Dress shirt", "قميص يومي | Casual shirt", "قميص بولو | Polo shirt", "قميص بياقة كلاسيكية | Classic collar shirt", "قميص مريح | Relaxed shirt"]],
  ["Men / رجال", "Trousers / بناطيل", 47, ["بنطال رسمي | Tailored trousers", "بنطال مستقيم | Straight trousers", "بنطال يومي | Casual trousers", "بنطال تشينو | Chino trousers", "بنطال مريح | Relaxed trousers"]],
  ["Men / رجال", "Tailoring / ملابس رسمية", 92, ["بليزر رجالي | Men's blazer", "سترة رسمية | Dress jacket", "جاكيت كلاسيكي | Classic jacket", "بليزر يومي | Casual blazer", "سترة أنيقة | Signature jacket"]],
  ["Men / رجال", "Knitwear / تريكو", 39, ["كنزة رجالية | Men's knit", "كارديغان رجالي | Men's cardigan", "كنزة برقبة عالية | High-neck knit", "كنزة كلاسيكية | Classic knit", "كنزة خفيفة | Lightweight knit"]],
  ["Men / رجال", "Outerwear / ملابس خارجية", 98, ["معطف طويل | Long coat", "جاكيت يومي | Everyday jacket", "معطف كلاسيكي | Classic coat", "جاكيت مبطن | Padded jacket", "جاكيت خفيف | Light jacket"]],
];
const COLORS = ["Ivory", "Obsidian", "Sand", "Charcoal", "Olive", "Navy", "Stone", "Burgundy"];
function makeFixtures() {
  return groups.flatMap(([category, subcategory, basePrice, titles], g) => titles.map((title, i) => {
    const n = g * 5 + i + 1;
    const SKU = PREFIX + String(n).padStart(3, "0");
    const description = "منتج تجريبي محلي من مجموعة HighStyle. الصورة المتوفرة من أصول المشروع للتوضيح فقط؛ الاسم والمقاس والسعر والمخزون بيانات اختبار وليست مواصفات أو عرض بيع فعلي. Local demo product. Existing catalog photo is illustrative; all specifications, price and inventory are test fixtures, not a real offer.";
    return { SKU, title: title + " · Studio " + String(n).padStart(2, "0"), category, subcategory, description,
      price: basePrice + i * 7, discount: n % 5 === 0 ? 15 : n % 3 === 0 ? 10 : 0,
      stockQuantity: 3 + (n * 7) % 25, reservedQuantity: 0, status: "Available" as const,
      metaTitle: "HighStyle Studio " + String(n).padStart(2, "0"), metaDescription: "Local test catalog only / كتالوج اختبار محلي",
      colors: [COLORS[(n - 1) % COLORS.length]], sizes: ["S", "M", "L", "XL"],
      tags: ["maison-local-demo", "test-fixture", category.split(" /")[0].toLowerCase(),
        "eta:SA:" + (2 + n % 6), "eta:AE:" + (3 + n % 4), "eta:SE:" + (4 + n % 5)],
      sourceFile: IMAGE_IDS[(n - 1) % IMAGE_IDS.length] + ".jpg" };
  }));
}
function validateLocalEnv(env: NodeJS.ProcessEnv) {
  const uri = env.MONGODB_ATLAS || "";
  if (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost):(?:27017|27018)\/highstyle_dev\?replicaSet=rs0$/.test(uri) || env.NODE_ENV !== "development" || env.APP_ENV !== "development" || env.PAYMENTS_ENABLED !== "false" || env.STRIPE_MODE !== "test" || env.LIVE_PAYMENTS_APPROVED !== "false") throw Error("Demo seed requires the isolated local highstyle_dev replica set and disabled payments.");
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32 || env.JWT_SECRET.includes("replace-with")) throw Error("Generate a strong local JWT secret with setup:local first.");
  return uri;
}
function withPlatformAdmin(source: string, id: string) {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw Error("Invalid local demo admin ID.");
  const regex = /^[ \t]*(?:export[ \t]+)?PLATFORM_ADMIN_IDS[ \t]*=.*$/gm;
  const lines = [...source.matchAll(regex)];
  if (lines.length > 1) throw Error("Remove duplicate PLATFORM_ADMIN_IDS entries in API/.env first.");
  const current = (parseEnv(source).PLATFORM_ADMIN_IDS || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  if (current.some(value => !/^[a-f0-9]{24}$/.test(value))) throw Error("Invalid existing PLATFORM_ADMIN_IDS; no configuration changed.");
  const value = "PLATFORM_ADMIN_IDS=" + [...new Set([...current, id.toLowerCase()])].join(",");
  if (lines.length) return source.replace(regex, value);
  const nl = source.includes("\r\n") ? "\r\n" : "\n";
  return source + (source.endsWith("\n") ? "" : nl) + value + nl;
}
function generatePassword() { return "Hs!" + randomBytes(18).toString("base64url") + "7a"; }
export { DEMO_EMAIL, DEMO_COMPANY, DEMO_MARKER, PREFIX, IMAGE_IDS, makeFixtures, validateLocalEnv, withPlatformAdmin, generatePassword };
