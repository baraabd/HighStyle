import type { PipelineStage } from "mongoose";
import type { DiscoveryFilters, Relaxation } from "../shared/discovery.js";
import { colorGroups } from "../shared/discoveryColors.js";

const synonyms = [
  ["shoes", "shoe", "sneakers", "sneaker", "trainers", "حذاء", "أحذية", "احذية", "سنيكرز"],
  ["run", "running", "جري", "للجري", "ركض", "للركض"],
  ["dress", "dresses", "فستان", "فساتين"],
  ["shirt", "shirts", "قميص", "قمصان"],
  ["bag", "bags", "handbag", "handbags", "حقيبة", "حقائب", "شنطة", "شنط"],
  ["jacket", "jackets", "جاكيت", "سترة"],
  ["coat", "coats", "معطف", "معاطف"],
  ["trousers", "pants", "بنطال", "بنطلون"],
  ["watch", "watches", "ساعة", "ساعات"],
  ["scarf", "scarves", "وشاح", "أوشحة"],
  ["leather", "جلد", "جلدي", "جلدية"],
  ["silk", "حرير", "حريري", "حريرية"],
  ["cotton", "قطن", "قطني", "قطنية"],
  ...colorGroups,
];

const vocabulary = new Map(synonyms.flatMap(group => group.map(word => [word, group] as const)));
const escapePattern = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function pattern(word: string, exact = false) {
  const aliases = vocabulary.get(word.toLowerCase().replace(/^ال/, "")) ?? [word];
  const body = aliases.map(escapePattern).join("|");
  return new RegExp(exact ? `^(?:${body})$` : `(?:${body})`, "i");
}

const rainProtection = /^(?:water[- ]?proof|(?:rain|water)[- ]?resistant|rainproof|(?:مقاوم|مضاد|عازل)ة? (?:للمطر|للماء|للمياه|للأمطار|للامطار))$/iu;
const matches = (word: string) => ({ $regexMatch: { input: "$_search", regex: pattern(word) } });
const join = (input: string) => ({
  $reduce: { input: { $ifNull: [input, []] }, initialValue: "", in: { $concat: ["$$value", " ", { $ifNull: ["$$this", ""] }] } },
});

function textStages(filters: DiscoveryFilters): PipelineStage[] {
  const { terms = [], excluded = [] } = filters;
  if (!terms.length && !excluded.length) return [];
  const stages: PipelineStage[] = [];
  for (const field of ["category", "subcategory"]) {
    stages.push({ $lookup: {
      from: field === "category" ? "categories" : "subcategories",
      localField: field, foreignField: "_id", as: "_" + field, let: { owner: "$company" },
      pipeline: [{ $match: { $expr: { $eq: ["$company", "$$owner"] } } }, { $project: { name: 1 } }],
    } });
  }
  stages.push({ $set: { _search: { $concat: [
    "$title", " ", "$SKU", " ", { $ifNull: ["$description", ""] }, join("$tags"),
    join("$colors"), join("$_category.name"), join("$_subcategory.name"),
    " ", { $ifNull: ["$fileFormat", ""] },
  ] } } });
  // Exclusions and publication/stock constraints are never relaxed.
  if (excluded.some(term => rainProtection.test(term))) stages.push({ $match: { rainproof: { $ne: true } } });
  if (excluded.length) stages.push({ $match: { $expr: { $not: [{ $or: excluded.map(matches) }] } } });
  return stages;
}

// Positive USD cents, rounded before and after the discount as in shared/catalogMoney.
const roundPositive = (value: object) => ({ $floor: { $add: [value, 0.5] } });
const cents = roundPositive({ $multiply: [{ $add: ["$price", Number.EPSILON] }, 100] });
export const effectiveCents = roundPositive({ $divide: [
  { $multiply: [cents, { $subtract: [100, { $ifNull: ["$discount", 0] }] }] }, 100,
] });

function optionMatch(field: "colors" | "sizes", values: string[]) {
  return { $anyElementTrue: [{ $map: {
    input: { $ifNull: ["$" + field, []] },
    in: { $or: values.map(value => ({
      $regexMatch: { input: { $ifNull: ["$$this", ""] }, regex: pattern(value, true) },
    })) },
  } }] };
}

/** Keep only the best tier across the entire catalog, before counting or slicing pages. */
export function rankingStages(filters: DiscoveryFilters): PipelineStage[] {
  const { terms = [], colors, sizes, minPrice, maxPrice, below, deliveryDays, rainproof } = filters;
  const stages = textStages(filters);
  const conditions: [Relaxation, object, object | number][] = [];
  if (colors?.length) conditions.push(["colors", optionMatch("colors", colors), 1]);
  if (sizes?.length) conditions.push(["sizes", optionMatch("sizes", sizes), 1]);
  const amount = "$_catalogEffectivePrice";
  if (minPrice != null) {
    const floor = Math.round(minPrice * 100);
    conditions.push(["minPrice", { $gte: [amount, floor] }, { $divide: [{ $subtract: [floor, amount] }, Math.max(1, floor)] }]);
  }
  if (maxPrice != null) {
    const ceiling = Math.round(maxPrice * 100) - (below ? 1 : 0);
    conditions.push(["maxPrice", { $lte: [amount, ceiling] }, { $divide: [{ $subtract: [amount, ceiling] }, Math.max(1, ceiling)] }]);
  }
  if (rainproof != null) conditions.push(["rainproof", { $eq: [{ $ifNull: ["$rainproof", null] }, rainproof] }, 1]);
  if (deliveryDays != null) {
    const estimate = { $ifNull: ["$deliveryDays", 366] };
    conditions.push(["deliveryDays", { $lte: [estimate, deliveryDays] }, { $subtract: [estimate, deliveryDays] }]);
  }
  if (!terms.length && !conditions.length) return stages;
  const misses = (checks: [string, object][]) => ({
    $concatArrays: [[], ...checks.map(([key, match]) => ({ $cond: [match, [], { $literal: [key] }] }))],
  });
  stages.push(
    { $set: {
      missingTerms: misses(terms.map(term => [term, matches(term)])),
      relaxed: misses(conditions.map(([key, condition]) => [key, condition])),
      _distance: { $add: [0, ...conditions.map(([, test, distance]) => ({ $cond: [test, 0, distance] }))] },
    } },
    // Product identity outranks any combination of optional attributes.
    { $project: {
      _catalogEffectivePrice: 1, title: 1, createdAt: 1, missingTerms: 1, relaxed: 1, _distance: 1,
      _loss: { $add: [{ $multiply: [{ $size: "$missingTerms" }, conditions.length + 1] }, { $size: "$relaxed" }] },
    } },
    { $setWindowFields: { output: { _best: { $min: "$_loss" } } } },
    { $match: { $expr: { $eq: ["$_loss", "$_best"] } } },
  );
  return stages;
}
