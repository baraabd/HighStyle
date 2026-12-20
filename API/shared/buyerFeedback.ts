// Public aggregate only. Never return free text, buyer ids or individual orders.
const phrases = {
  quality: /\b(?:excellent|great|good|high) quality\b|جود(?:ته|ة|تها) (?:جيده|جيدة|ممتازة|ممتازه|رائعة)/u,
  comfort: /\b(?:very |so |really )?comfortable\b|(?:^|\s)مريح(?:ه|ة)?(?:\s|$)/u,
  poorQuality: /\b(?:poor|bad|low) quality\b|جود(?:ته|ة|تها) (?:سيئة|ضعيفة|سيئه|ضعيفه)/u,
  uncomfortable: /\buncomfortable\b|(?:غير|مو|مش) مريح/u,
  small: /\b(?:runs? small|too small|smaller than expected)\b|(?:اصغر من المتوقع|المقاس صغير|مقاسه صغير)/u,
  large: /\b(?:runs? large|too big|larger than expected)\b|(?:اكبر من المتوقع|المقاس كبير|مقاسه كبير)/u,
  trueFit: /\b(?:true[- ]to[- ]size|fits? as expected)\b|(?:المقاس مطابق|مقاسه مطابق|المقاس مضبوط)/u,
};
export type Signal = keyof typeof phrases;
export type BuyerFeedback = {
  count: number;
  stars: number;
  signals: Record<Signal, number>;
  trueSizes: { size: string; votes: number; total: number }[];
};

export const sampleLimit = 60;
export const cohortMinimum = 3;
type Feedback = { rating: number; comment: string; size?: string | null };
const signals = Object.keys(phrases) as Signal[];

export function buyerFeedback(reviews: readonly Feedback[]): BuyerFeedback {
  const result: BuyerFeedback = {
    count: 0, stars: 0, trueSizes: [],
    signals: { quality: 0, comfort: 0, poorQuality: 0, uncomfortable: 0, small: 0, large: 0, trueFit: 0 },
  };
  const fitBySize = new Map<string, { votes: number; total: number }>();
  for (const { rating, comment, size } of reviews.slice(0, sampleLimit)) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || typeof comment !== "string") continue;
    result.count++;
    result.stars += rating;
    const normalized = comment.toLowerCase().normalize("NFKC").replace(/[\u064B-\u065F\u0640]/gu, "").replace(/[أإآ]/gu, "ا");
    const mentions = new Set<Signal>();
    for (const part of normalized.split(/[.,!?\n؛،؟]+/u)) {
      // Prefer missing a mention to turning "not true to size" into a recommendation.
      if (/\b(?:not|never|isn't|wasn't|isn’t|wasn’t|no)\b|(?:^|\s)(?:لا|لم|ليس|ليست|ما|غير|مو|مش)\s/u.test(part)) {
        if (/(?:غير|مو|مش) مريح/u.test(part)) mentions.add("uncomfortable");
        continue;
      }
      for (const key of signals) if (phrases[key].test(part)) mentions.add(key);
    }
    const fit = (["small", "large", "trueFit"] as const).filter(key => mentions.has(key));
    if (fit.length > 1) for (const key of fit) mentions.delete(key);
    for (const mention of mentions) result.signals[mention]++;
    if (fit.length !== 1 || !size || size.length > 32) continue;
    const group = fitBySize.get(size) ?? { votes: 0, total: 0 };
    group.total++;
    if (fit[0] === "trueFit") group.votes++;
    fitBySize.set(size, group);
  }
  for (const [size, group] of fitBySize) {
    if (group.total >= cohortMinimum && group.votes > group.total / 2) result.trueSizes.push({ size, ...group });
  }
  result.trueSizes.sort((a, b) => b.votes / b.total - a.votes / a.total || b.total - a.total);
  return result;
}

export function validFeedback(value: unknown): value is BuyerFeedback {
  if (!value || typeof value !== "object") return false;
  const { count, stars, signals: distribution, trueSizes } = value as Partial<BuyerFeedback>;
  if (typeof count !== "number" || !Number.isInteger(count) || count < cohortMinimum || count > sampleLimit ||
      typeof stars !== "number" || !Number.isInteger(stars) || stars < count || stars > 5 * count ||
      !distribution || !Array.isArray(trueSizes) || trueSizes.length > count) return false;
  return signals.every(key => Number.isInteger(distribution[key]) && distribution[key] >= 0 && distribution[key] <= count) &&
    trueSizes.every(group => group && typeof group.size === "string" && group.size.length <= 32 &&
      Number.isInteger(group.votes) && Number.isInteger(group.total) && group.total >= cohortMinimum &&
      group.total <= count && group.votes <= group.total && group.votes > group.total / 2);
}
