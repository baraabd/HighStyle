import { secureLink } from "../storefront/commerce.ts";

export const reasons = ["SIZE", "CHANGE", "DEFECT", "WRONG"] as const;
export type Reason = typeof reasons[number];

export function needsEvidence(reason: Reason) {
  return reason === "WRONG" || reason === "DEFECT";
}

// Both fulfilment paths accept the same evidence. Ignore hidden inputs after
// switching away from an issue to a change-of-mind return.
export function readReturnDetails(data: FormData, reason: Reason, purchased: number) {
  const quantity = Number(data.get("quantity"));
  const note = String(data.get("note") ?? "").trim();
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > purchased || note.length > 1000) return null;
  const evidence = needsEvidence(reason) ?
    data.getAll("photo").map(value => String(value).trim()).filter(Boolean) : [];
  if (needsEvidence(reason) && (!note || !evidence.length || evidence.length > 3 ||
      evidence.some(url => url.length > 2048 || !secureLink(url)))) return null;
  return { reason, quantity, note, evidence };
}
