import { countryCode, type DeliveryAddress } from "../../../API/shared/checkoutAddress.ts";

type Place = readonly [code: string, city: string, region: string, arabicCity: string, arabicRegion: string, alias?: string];

// Local suggestions only. A city is never precise enough to choose a postal code or building.
const places: readonly Place[] = [
  ["SA", "Riyadh", "Riyadh", "الرياض", "الرياض"],
  ["SA", "Jeddah", "Makkah", "جدة", "مكة المكرمة", "Jidda"],
  ["SA", "Makkah", "Makkah", "مكة المكرمة", "مكة المكرمة", "Mecca"],
  ["SA", "Medina", "Medina", "المدينة المنورة", "المدينة المنورة", "Madinah"],
  ["SA", "Dammam", "Eastern Province", "الدمام", "المنطقة الشرقية"],
  ["SA", "Khobar", "Eastern Province", "الخبر", "المنطقة الشرقية"],
  ["AE", "Dubai", "Dubai", "دبي", "دبي"],
  ["AE", "Abu Dhabi", "Abu Dhabi", "أبو ظبي", "أبو ظبي"],
  ["AE", "Sharjah", "Sharjah", "الشارقة", "الشارقة"],
  ["KW", "Kuwait City", "Capital", "مدينة الكويت", "العاصمة", "الكويت"],
  ["BH", "Manama", "Capital", "المنامة", "العاصمة"],
  ["QA", "Doha", "Doha", "الدوحة", "الدوحة"],
  ["OM", "Muscat", "Muscat", "مسقط", "مسقط"],
  ["SE", "Göteborg", "Västra Götaland", "غوتنبرغ", "فسترا يوتالاند", "Gothenburg"],
  ["SE", "Stockholm", "Stockholm", "ستوكهولم", "ستوكهولم"],
  ["SE", "Malmö", "Skåne", "مالمو", "سكونه"],
  ["SY", "Aleppo", "Aleppo", "حلب", "حلب"],
  ["SY", "Damascus", "Damascus", "دمشق", "دمشق"],
];

function searchKey(value: string) {
  return value.trim().normalize("NFD").toLowerCase().replace(/[\p{M} ]/gu, "").replace(/^ال/, "");
}

export function cityOptions(address: DeliveryAddress, locale: string) {
  const query = searchKey(address.city);
  if (query.length < 2) return [];
  const selected = countryCode(address.country);
  const names = new Intl.DisplayNames(locale, { type: "region" });
  return places.flatMap(([code, city, region, arabic, arabicRegion, alias]) => {
    if (address.country.trim() && selected !== code) return [];
    if (![city, arabic, alias].some(name => name && searchKey(name).startsWith(query))) return [];
    const option = {
      city: locale === "ar" ? arabic : city,
      state: locale === "ar" ? arabicRegion : region,
      country: address.country.trim() || names.of(code) || code,
    };
    if (option.city === address.city && option.state === address.state && option.country === address.country) return [];
    return [option];
  }).slice(0, 3);
}
