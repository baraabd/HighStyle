export const fallbackLng = "en";
export const languageNames = {
  en: "English", ar: "العربية", es: "Español",
  fr: "Français", pt: "Português", sv: "Svenska",
} as const;
export type AdminLanguage = keyof typeof languageNames;
export const languages = Object.keys(languageNames) as AdminLanguage[];
export const defaultNS = "translation";

export function getOptions(lng = fallbackLng, ns: string | string[] = defaultNS) {
  return { supportedLngs: languages, fallbackLng, lng, fallbackNS: defaultNS, defaultNS, ns };
}
