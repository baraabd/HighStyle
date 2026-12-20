import { colorGroups } from "../../../../API/shared/discoveryColors.ts";
import type { DiscoveryFilters } from "../../../../API/shared/discovery.ts";

const colors = new Set(colorGroups.flat());
const weekdays = [
  ["sunday", "sun", "الأحد", "الاحد", "أحد", "احد"],
  ["monday", "mon", "الإثنين", "الاثنين", "إثنين", "اثنين"],
  ["tuesday", "tue", "الثلاثاء", "ثلاثاء"],
  ["wednesday", "wed", "الأربعاء", "الاربعاء", "أربعاء", "اربعاء"],
  ["thursday", "thu", "الخميس", "خميس"],
  ["friday", "fri", "الجمعة", "الجمعه", "جمعة"],
  ["saturday", "sat", "السبت", "سبت"],
];

function normalize(query: string) {
  return query.slice(0, 120).normalize("NFKC")
    .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))
    .replace(/[ـً-ْ٬]/g, "").replace(/٫/g, ".")
    .replace(/(\d),(?=\d{3}(?:\D|$))/g, "$1")
    .replace(/[\0،,؛;!؟?:]|\.(?=\s|$)/g, " ").replace(/و(?=\d)/g, "و ")
    .replace(/(<=|[<≤$])/g, " $1 ").replace(/\s+/g, " ").trim();
}

function extractDelivery(source: string, filters: DiscoveryFilters, today: number) {
  return source
    .replace(/(?:^| )(?:before|by|قبل|بحلول|حتى) (?:يوم )?(\S+)(?= |$)/giu, (phrase, word: string) => {
      const day = weekdays.findIndex(names => names.includes(word.toLowerCase()));
      if (day < 0) return phrase;
      const days = (day - today + 7) % 7;
      // "Before" excludes the named weekday. On that same day target the next week.
      filters.deliveryDays = /^(before|قبل) /i.test(phrase.trim()) ? (days || 7) - 1 : days;
      return " ";
    })
    .replace(/(?:^| )(?:within|in|خلال|في غضون) (\d{1,3}) (?:days?|أيام|ايام|يوم|يوما)(?= |$)/giu,
      (phrase, days: string) => {
        if (Number(days) > 365) return phrase;
        filters.deliveryDays = Number(days);
        return " ";
      })
    .replace(/(?:^| )(?:by |بحلول )?(today|tomorrow|اليوم|غدا|غد)(?= |$)/giu, (_, day: string) => {
      filters.deliveryDays = /^(today|اليوم)$/i.test(day) ? 0 : 1;
      return " ";
    });
}

function extractPrices(source: string, filters: DiscoveryFilters) {
  const cleaned = source
    .replace(/(?:^| )(?:between|from|بين|من) (?:\$ )?(\d+(?:\.\d{1,2})?) (?:and|to|و|إلى|الى) (?:\$ )?(\d+(?:\.\d{1,2})?)(?= |$)/giu,
      (phrase, low: string, high: string) => {
        if (Number(low) > Number(high) || Number(high) > 1_000_000) return phrase;
        filters.minPrice = Number(low);
        filters.maxPrice = Number(high);
        return " ";
      });
  return cleaned.replace(/(?:^| )(under|below|less than|<|تحت|[أا]قل من|up to|at most|max|≤|<=|حتى|بحد أقصى|لا يتجاوز|at least|from|من|على الأقل) (?:\$ )?(\d+(?:\.\d{1,2})?)(?= |$)/giu,
    (phrase, operator: string, value: string) => {
      const amount = Number(value);
      if (amount > 1_000_000) return phrase;
      if (/^(at least|from|من|على الأقل)$/i.test(operator)) {
        if (filters.maxPrice != null && (amount > filters.maxPrice || (filters.below && amount === filters.maxPrice))) return phrase;
        filters.minPrice = amount;
      } else {
        const strict = /^(under|below|less than|<|تحت|[أا]قل من)$/i.test(operator);
        const floor = filters.minPrice ?? 0;
        if (amount < floor || (strict && amount === floor)) return phrase;
        filters.maxPrice = amount;
        if (strict) filters.below = true;
        else delete filters.below;
      }
      return " ";
    });
}

function colorName(word: string) {
  const bare = word.replace(/^و?(?:ب?ال)?/, "");
  return colors.has(word.toLowerCase()) ? word : colors.has(bare) ? bare : undefined;
}

const filler = new Set([
  "and", "or", "in", "with", "for", "a", "an", "the", "show", "me", "find", "please", "that", "price",
  "arrive", "arrives", "arriving", "delivered", "delivery", "deliver", "ship", "ships", "shipping",
  "أريد", "اريد", "أبحث", "ابحث", "اعرض", "لي", "عن", "أو", "او", "و", "في", "بسعر", "سعر", "مع",
  "يصل", "يصلني", "تصل", "تصلني", "يوصل", "توصيل", "التوصيل", "بدءا",
]);
const currency = /^(?:\$|usd|dollars?|دولار(?:ا|ات)?)$/i;
const size = /^(?:[2-5]?xl|x{0,3}[sl]|m)$/i;
const colorPrefix = /^(?:colou?r|لون|بلون|اللون|باللون)$/i;
const exclusion = /^(?:without|except|excluding|not|بدون|دون|باستثناء|عدا|بلا|غير)$/i;

// Group water resistance phrases as one token, including when negated.
const tokens = /(water[- ]?proof|(?:rain|water)[- ]?resistant|rainproof|(?:مقاوم|مضاد|عازل)ة? (?:للمطر|للماء|للمياه|للأمطار|للامطار))(?= |$)|\S+/giu;

/** Apply phrases before classifying individual words so a price cannot become a size or SKU. */
export function parseIntent(query: string, now = new Date()): DiscoveryFilters {
  const filters: DiscoveryFilters = {};
  const add = (field: "terms" | "sizes" | "colors" | "excluded", word: string) => {
    const values = filters[field] ??= [];
    if (values.length < (field === "terms" ? 16 : 8) &&
      !values.some(value => value.toLowerCase() === word.toLowerCase())) values.push(word.slice(0, 120));
  };
  const rest = extractDelivery(normalize(query), filters, now.getDay());
  const words = Array.from(extractPrices(rest, filters).matchAll(tokens));
  for (let i = 0; i < words.length; i++) {
    const [word, rainproof] = words[i];
    const next = words[i + 1]?.[0];
    if (filler.has(word.toLowerCase())) continue;
    if (currency.test(word) && (filters.maxPrice !== undefined || filters.minPrice !== undefined)) continue;
    if (rainproof) {
      filters.rainproof = true;
    } else if (next && exclusion.test(word)) {
      if (colorPrefix.test(next) && words[i + 2]) i++;
      const value = words[++i][0];
      add("excluded", colorName(value) ?? value);
    } else if (word.startsWith("-") && word.length > 1) {
      add("excluded", word.slice(1));
    } else if (next && /^(?:size|مقاس|قياس|بمقاس|بقياس|حجم)$/i.test(word)) {
      add("sizes", next.toUpperCase());
      i++;
    } else if (next && colorPrefix.test(word)) {
      add("colors", colorName(next) ?? next);
      i++;
    } else if (size.test(word)) {
      add("sizes", word.toUpperCase());
    } else {
      const color = colorName(word);
      if (color) add("colors", color);
      else add("terms", word);
    }
  }
  return filters;
}
