import { z } from "zod";
import { check, country } from "./pricing";

const prefixes = { SA: "+966", AE: "+971", KW: "+965", QA: "+974", BH: "+973", OM: "+968" };
const text = (length: number) => z.string().trim().min(1).max(length).regex(/^[^\p{Cc}<>]+$/u);
export const productId = z.string().regex(/^[a-f\d]{24}$/i).toLowerCase();
export const purchase = z.strictObject({
  productId, quantity: z.int().min(1).max(99), quoteKey: z.string().regex(/^[a-f\d]{64}$/),
  paymentMethod: z.enum(["TABBY", "TAMARA"]).nullish(),
  requestKey: z.uuid(), locale: z.enum(["ar", "en", "es", "sv", "fr", "pt"]),
  firstName: text(60), lastName: text(60), street: text(150), city: text(70), state: text(70),
  postalCode: z.string().trim().regex(/^[0-9A-Za-z -]{1,12}$/),
  country, shortAddress: z.string().trim().toUpperCase().max(8).nullish(),
  phone: z.string().trim().regex(/^\+\d{10,13}$/),
});
export type Checkout = z.infer<typeof purchase>;

export function delivery(value: unknown): Checkout {
  const result = purchase.safeParse(value);
  check(result.success, "Invalid Gulf checkout details");
  const dto = result.data;
  check(dto.phone.startsWith(prefixes[dto.country]), "Phone and country do not match");
  if (dto.country === "SA") {
    check(/^[A-Z]{4}\d{4}$/.test(dto.shortAddress ?? "") && /^\d{5}$/.test(dto.postalCode),
      "Saudi short address and five-digit postal code required");
  } else {
    check(!dto.shortAddress, "Unexpected short address");
  }
  return dto;
}
