import { region, warehouse } from "../../dispatch/policy.ts";
import { availableUnits, discountedAmount, formatMoney, type Locale, type Product, type ProductKind } from "../commerce.ts";

export const COMPARISON_LIMIT = 4;
type Difference = { label: string; values: string[] };

// Option order, casing and duplicate entries are merchandising details, not differences.
function options(items?: string[] | null) {
  const values = new Map<string, string>();
  for (const item of items ?? []) {
    const value = item.trim();
    if (value) values.set(value.toLowerCase(), value);
  }
  return [...values.keys()].sort().map(key => values.get(key)).join(" · ");
}

export function differences(products: readonly Product[], kind: ProductKind, locale: Locale): Difference[] {
  const rows: Difference[] = [];
  if (products.length < 2) return rows;
  const ar = locale === "ar";
  const add = (label: string, value: (product: Product) => string | null | undefined) => {
    const values = products.map(product => value(product)?.trim() || "—");
    if (new Set(values.map(cell => cell.toLowerCase())).size > 1) rows.push({ label, values });
  };

  add(ar ? "السعر" : "Price", p => formatMoney(discountedAmount(p), locale));
  add(ar ? "الفئة" : "Category", p => p.category?.name);
  if (kind === "physical") {
    const days = new Intl.NumberFormat(locale, { style: "unit", unit: "day", unitDisplay: "long" });
    add(ar ? "التوفر" : "Availability", p => availableUnits(p) ? (ar ? "متوفر" : "In stock") : (ar ? "نفد" : "Sold out"));
    add(ar ? "بلد الشحن" : "Dispatch country", p => {
      const country = warehouse(p.cjCountryCode);
      return country ? region(country, locale) : null;
    });
    add(ar ? "التوصيل المتوقع" : "Est. delivery", p => p.deliveryDays == null ? null :
      p.deliveryDays === 0 ? (ar ? "اليوم" : "Today") : days.format(p.deliveryDays));
    add(ar ? "مقاومة المطر" : "Rainproof", p => p.rainproof == null ? null :
      p.rainproof ? (ar ? "نعم" : "Yes") : (ar ? "لا" : "No"));
    add(ar ? "المقاسات" : "Sizes", p => options(p.sizes));
    add(ar ? "الألوان" : "Colours", p => options(p.colors));
  } else {
    add(ar ? "صيغة الملف" : "Format", p => p.fileFormat);
    add(ar ? "حجم الملف" : "File size", p => p.fileSize);
    add(ar ? "الإصدار" : "Version", p => p.version);
    add(ar ? "التوافق" : "Compatibility", p => options(p.compatibility));
  }
  const rate = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  add(ar ? "إعادة الشراء" : "Repurchase rate", p => p.repurchaseRate == null ? null : rate.format(p.repurchaseRate / 100));
  return rows;
}
