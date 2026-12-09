import { z } from 'zod';

export const GOVERNORATES = [
  'دمشق', 'ريف دمشق', 'حلب', 'اللاذقية', 'طرطوس', 'حمص', 'حماة',
  'إدلب', 'درعا', 'السويداء', 'القنيطرة', 'دير الزور', 'الرقة', 'الحسكة'
] as const;
export const Governorate = z.enum(GOVERNORATES);
export const Gender = z.enum(['WOMEN', 'MEN', 'UNISEX']);
export const Fulfillment = z.enum(['READY_TO_SHIP', 'ON_DEMAND_IMPORT', 'BESPOKE_TAILORED']);
export const GarmentCategory = z.enum(['COATS', 'SUITS', 'EVENING', 'ABAYAS', 'BLAZERS', 'DRESSES', 'ACCESSORIES', 'SHIRTS', 'OTHER']);
export const RequestStatus = z.enum(['SUBMITTED', 'QUOTED', 'AWAITING_DEPOSIT', 'IN_PROGRESS', 'QC_PENDING', 'SHIPPED', 'DELIVERED', 'DISPUTED', 'CANCELLED']);
export const MoneyString = z.string().regex(/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/, 'مبلغ غير صالح');
export const MeasurementSchema = z.object({
  heightCm: z.number().min(80).max(250).optional(),
  weightKg: z.number().min(20).max(300).optional(),
  chestCm: z.number().min(30).max(220).optional(),
  waistCm: z.number().min(30).max(220).optional(),
  hipsCm: z.number().min(30).max(240).optional(),
  sleeveCm: z.number().min(15).max(110).optional(),
  totalLengthCm: z.number().min(20).max(220).optional()
}).strict();
export type Measurements = z.infer<typeof MeasurementSchema>;

export const AiStructuredSpec = z.object({
  category: GarmentCategory,
  silhouette: z.string().trim().min(2).max(120),
  suggestedFabric: z.string().trim().min(2).max(120),
  notes: z.array(z.string().trim().max(250)).max(12),
  fulfillment: Fulfillment
}).strict();
export type StructuredSpec = z.infer<typeof AiStructuredSpec>;

export const RequestDraftSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(2000),
  productId: z.string().cuid().optional(),
  imageKey: z.string().min(5).max(300).optional(),
  gender: Gender,
  fulfillment: Fulfillment,
  countryCode: z.string().regex(/^[A-Z]{2}$/).default('SY'),
  governorate: z.string().trim().min(1).max(120),
  fabricPreference: z.string().max(120).optional(),
  colorPreference: z.string().max(80).optional(),
  measurements: MeasurementSchema.optional(),
  saveMeasurements: z.boolean().default(false),
  shareForQuotes: z.boolean().default(false),
  aiStructuredSpec: AiStructuredSpec
}).strict().refine(v => v.countryCode !== 'SY' || GOVERNORATES.includes(v.governorate as typeof GOVERNORATES[number]), { message: 'Select a Syrian governorate', path: ['governorate'] }).refine(v => v.fulfillment === v.aiStructuredSpec.fulfillment, { message: 'نوع التنفيذ لا يطابق المواصفات المنظمة', path: ['aiStructuredSpec','fulfillment'] });
export type RequestDraft = z.infer<typeof RequestDraftSchema>;

export const IntakeSchema = z.object({
  description: z.string().trim().min(10).max(2000),
  gender: Gender,
  fulfillment: Fulfillment,
  fabricPreference: z.string().max(120).optional(),
  colorPreference: z.string().max(80).optional()
}).strict();
export const ProductFiltersSchema = z.object({
  search: z.string().trim().max(100).optional(),
  gender: Gender.optional(),
  fulfillment: Fulfillment.optional(),
  category: GarmentCategory.optional(),
  fabric: z.string().max(100).optional(),
  brand: z.string().max(100).optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(12)
});
export const QuoteSchema = z.object({
  priceUsd: MoneyString.refine((v) => Number(v) > 0),
  depositPercent: z.number().int().min(10).max(100),
  estimatedDays: z.number().int().min(1).max(365),
  notes: z.string().trim().min(3).max(1000),
  providerId: z.string().cuid().optional()
}).strict();
export const TopupSchema = z.object({ amountUsd: MoneyString.refine((v) => Number(v) >= 1 && Number(v) <= 10000), note: z.string().max(300).optional() }).strict();
export const TopupConfirmSchema = z.object({ externalReference: z.string().trim().min(5).max(120) }).strict();
export const DisputeSchema = z.object({ reason: z.string().trim().min(15).max(2500) }).strict();
export const DisputeResolveSchema = z.object({ decision: z.enum(['REFUND_CUSTOMER', 'RELEASE_PROVIDER']), resolution: z.string().trim().min(10).max(1500) }).strict();
export const StatusSchema = z.object({ status: RequestStatus }).strict();
export const PresignSchema = z.object({ fileName: z.string().trim().min(1).max(120), mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']), sizeBytes: z.number().int().min(1).max(8_000_000) }).strict();
export const OtpRequestSchema = z.object({ email: z.string().trim().email().max(255).transform((e) => e.toLowerCase()) });
export const OtpVerifySchema = OtpRequestSchema.extend({ code: z.string().regex(/^\d{6}$/), displayName: z.string().trim().min(2).max(80).optional() });
export const USD = (value: string | number) => new Intl.NumberFormat('ar-SY', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(Number(value));

export const QualityInspectionSchema = z.object({
  specificationMatched: z.boolean(), authenticityChecked: z.boolean(),
  notes: z.string().trim().min(10).max(1500)
}).strict();

export const ProfilePreferencesSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  phone: z.union([z.string().regex(/^\+?\d{9,15}$/), z.literal('')]).default(''),
  whatsappOptIn: z.boolean()
}).strict().refine(v => !v.whatsappOptIn || !!v.phone, { message: 'رقم الهاتف مطلوب لإشعارات واتساب', path: ['phone'] });
