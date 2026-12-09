/**
 * Source references, not trusted application backends.
 * These Vercel previews are NOT an identity provider, commerce API, or SSO.
 * HighStyle must own sessions, data, and all writes.
 */
export const MAISON_PORTALS = [
  {
    id: "storefront",
    titleAr: "معاينة متجر المنتجات",
    titleEn: "Storefront visual reference",
    previewUrl: "https://maison-damas-syria-preview.vercel.app/",
    integrationStage: "reference-only",
  },
  {
    id: "admin",
    titleAr: "معاينة لوحة الإدارة",
    titleEn: "Admin visual reference",
    previewUrl: "https://maison-damas-admin-preview.vercel.app/",
    integrationStage: "reference-only",
  },
  {
    id: "merchant",
    titleAr: "معاينة بوابة التاجر",
    titleEn: "Merchant visual reference",
    previewUrl: "https://maison-damas-merchant-preview.vercel.app/",
    integrationStage: "reference-only",
  },
  {
    id: "studio",
    titleAr: "معاينة مركز إدارة المتجر",
    titleEn: "Merchant Studio visual reference",
    previewUrl: "https://maison-damas-merchant-studio-2027.vercel.app/",
    integrationStage: "reference-only",
  },
  {
    id: "photo-ai",
    titleAr: "معاينة استيراد الصور بالذكاء الاصطناعي",
    titleEn: "Photo AI visual reference",
    previewUrl: "https://maison-damas-photo-ai-import-previe.vercel.app/",
    integrationStage: "reference-only",
  },
  {
    id: "product-wizard",
    titleAr: "معاينة إنشاء المنتج",
    titleEn: "Product wizard visual reference",
    previewUrl: "https://maison-damas-product-wizard-2027.vercel.app/",
    integrationStage: "reference-only",
  },
] as const;

