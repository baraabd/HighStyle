import assert from "node:assert/strict";
import test from "node:test";
import { parseIntent } from "../components/storefront/discovery/parseIntent.ts";

const sunday = new Date(2026, 11, 20, 23, 55);

test("the Arabic running shoe request becomes independent filters and preserves an exclusive budget", () => {
  const expected = { terms: ["حذاء", "جري"], rainproof: true, below: true, maxPrice: 120, deliveryDays: 4 };
  assert.deepEqual(parseIntent("حذاء جري مقاوم للمطر تحت 120 دولار يصل قبل الجمعة", sunday), expected);
  assert.deepEqual(parseIntent("أريد حذاء جري مُقاوم للمطر، أقل من ١٢٠ دولارًا يصلني قبل يوم الجمعة.", sunday), expected);
  assert.deepEqual(parseIntent("water-resistant running shoes under $120 arriving before Friday", sunday),
    { ...expected, terms: ["running", "shoes"] });
});

test("strict and inclusive weekday deadlines use local calendar days, including week rollover", () => {
  const friday = new Date(2026, 11, 25);
  assert.deepEqual(parseIntent("delivered by Friday", friday), { deliveryDays: 0 });
  assert.deepEqual(parseIntent("قبل الجمعة", friday), { deliveryDays: 6 });
  assert.deepEqual(parseIntent("قبل السبت", friday), { deliveryDays: 0 });
  assert.deepEqual(parseIntent("بحلول الاثنين", friday), { deliveryDays: 3 });
  assert.deepEqual(parseIntent("by tomorrow"), { deliveryDays: 1 });
  assert.deepEqual(parseIntent("يصل اليوم"), { deliveryDays: 0 });
});

test("numeric sizes, explicit exclusions, localized prices, colors and transit times are distinct", () => {
  assert.deepEqual(parseIntent("سترة كحلية أو بالأحمر مقاس ٤٢ بين ٨٠ و١٢٥٫٥٠ دولار تصل خلال ٣ أيام بدون اللون الأبيض"), {
    terms: ["سترة"], colors: ["كحلية", "أحمر"], sizes: ["42"], excluded: ["أبيض"],
    minPrice: 80, maxPrice: 125.5, deliveryDays: 3,
  });
  assert.deepEqual(parseIntent("Blue shirt size xl -black without leather up to $1,200 in 5 days"), {
    terms: ["shirt"], sizes: ["XL"], colors: ["Blue"], excluded: ["black", "leather"],
    maxPrice: 1200, deliveryDays: 5,
  });
  assert.deepEqual(parseIntent("shoes size 8.5 from $9.50 to $99.99"), {
    terms: ["shoes"], sizes: ["8.5"], minPrice: 9.5, maxPrice: 99.99,
  });
  assert.deepEqual(parseIntent("فستان حتى ۱۲۳ دولار"), { terms: ["فستان"], maxPrice: 123 });
  assert.deepEqual(parseIntent("sneakers without waterproof coating"),
    { terms: ["sneakers", "coating"], excluded: ["waterproof"] });
  assert.deepEqual(parseIntent("حذاء غير مقاوم للمطر"), { terms: ["حذاء"], excluded: ["مقاوم للمطر"] });
});

test("preserves SKU punctuation, brands, accented color names and unique terms", () => {
  assert.deepEqual(parseIntent("HS-DEMO-2027-001"), { terms: ["HS-DEMO-2027-001"] });
  assert.deepEqual(parseIntent("Lumière Boots boots colour rosé M m"), {
    terms: ["Lumière", "Boots"], colors: ["rosé"], sizes: ["M"],
  });
  assert.deepEqual(parseIntent("  "), {});
});

test("invalid or unbounded numbers do not escape the discovery input limits", () => {
  assert.equal(parseIntent("under 0").below, undefined);
  assert.equal(parseIntent("from 100 under 100").maxPrice, undefined);
  assert.equal(parseIntent("under 100 from 120").minPrice, undefined);
  assert.deepEqual(parseIntent("coat\0black"), { terms: ["coat"], colors: ["black"] });
  assert.equal(parseIntent("under $1000001").maxPrice, undefined);
  assert.equal(parseIntent("within 366 days").deliveryDays, undefined);
  assert.equal(parseIntent("x".repeat(300)).terms?.[0].length, 120);
  assert.equal(parseIntent(Array.from({ length: 25 }, (_, n) => "x" + n).join(" ")).terms?.length, 16);
  assert.equal(parseIntent("-a -b -c -d -e -f -g -h -i").excluded?.length, 8);
});
