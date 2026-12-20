import { z } from "zod";
import { check, country } from "./pricing";

import { prefixes } from "../shared/catalogMoney.js";
const text = (length: number) => z.string().trim().min(1).max(length).regex(/^[^\p{Cc}<>]+$/u);
export const productId = z.string().regex(/^[a-f\d]{24}$/i).toLowerCase();
export const purchase = z.strictObject({
  productId, quantity: z.int().min(1).max(99), quoteKey: z.string().regex(/^[a-f\d]{64}$/),
  paymentMethod: z.enum(["TABBY", "TAMARA"]).nullish(),
  requestKey: z.uuid(), locale: z.enum(["ar", "en", "es", "sv", "fr", "pt"]),
  firstName: text(60), lastName: text(60), street: text(150), city: text(70), state: text(70),
  postalCode: z.string().trim().regex(/^[0-9A-Za-z -]{1,12}$/).regex(/[0-9A-Za-z]/),
  country, shortAddress: z.string().trim().toUpperCase().max(8).nullish(),
  phone: z.string().trim().regex(/^\+\d{10,13}$/),
});
export type Checkout = z.infer<typeof purchase>;

export function phoneMatches(code: Checkout["country"], phone: string) {
  return phone.startsWith(prefixes[code]);
}

export function validDestination(code: Checkout["country"], postalCode: string, shortAddress?: string | null) {
  return code === "SA"
    ? /^[A-Z]{4}\d{4}$/.test(shortAddress ?? "") && /^\d{5}$/.test(postalCode)
    : !shortAddress;
}

export function delivery(value: unknown): Checkout {
  const result = purchase.safeParse(value);
  check(result.success, "Invalid Gulf checkout details");
  const dto = result.data;
  check(phoneMatches(dto.country, dto.phone), "Phone and country do not match");
  check(validDestination(dto.country, dto.postalCode, dto.shortAddress),
    dto.country === "SA" ? "Saudi short address and five-digit postal code required" : "Unexpected short address");
  return dto;
}
