/** Stored on the catalog item and copied into the order at checkout. */
export const purchaseFields = {
  warrantyMonths: { type: Number, min: 1, max: 600, validate: (months: number | null) => months === null || Number.isSafeInteger(months) },
  manualText: { type: String, trim: true, maxlength: 20_000, select: false },
} as const;

export type PurchaseFields = { warrantyMonths?: number | null; manualText?: string | null };

export function purchaseSnapshot(item: PurchaseFields) {
  return {
    warrantyMonths: item.warrantyMonths,
    manualText: item.manualText,
    hasManual: Boolean(item.manualText?.trim()),
  };
}

// Capture the issuer once. Configuration changes must not rewrite earlier invoices.
export function invoiceIssuer() {
  const name = process.env.INVOICE_ISSUER_NAME?.trim();
  const address = process.env.INVOICE_ISSUER_ADDRESS?.trim();
  const taxId = process.env.INVOICE_ISSUER_TAX_ID?.trim();
  if (!name || !address || !taxId) return undefined;
  return { name, address, taxId };
}
