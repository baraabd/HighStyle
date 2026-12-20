import Order = require("../Model/orderModel");
import CustomError = require("../Utilities/CustomError");
import { objectId, requireCustomer, type Identity } from "../Security/access";
import { scaleFor } from "../shared/catalogMoney.js";

function purchaseFilter(identity: Identity, orderId: string) {
  return {
    customer: requireCustomer(identity), _id: objectId(orderId, "Order"),
    paymentStatus: { $in: ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"] as const },
    exchange: { $exists: false },
  };
}

// A one-month warranty on Jan 31 ends on the last day of February, not in March.
export function warrantyExpiry(start?: Date | null, months?: number | null) {
  if (!start || !months || !Number.isSafeInteger(months) || months < 1 || months > 600) return null;
  const expiry = new Date(start);
  expiry.setUTCMonth(start.getUTCMonth() + months + 1, 0);
  expiry.setUTCDate(Math.min(start.getUTCDate(), expiry.getUTCDate()));
  return expiry.toISOString();
}

function findPurchase(identity: Identity, orderId: string) {
  return Order.findOne(purchaseFilter(identity, orderId)).select([
    "currency", "amountMinor", "shippingMinor", "deliveryTerms", "dutyMinor", "taxMinor",
    "invoiceIssuer", "inventoryCommittedAt", "deliveredAt", "createdAt", "checkoutEmail",
    "recipientFirst", "recipientLast", "shippingAddress", "products._id", "products.productId",
    "products.productType", "products.title", "products.quantity", "products.size", "products.color",
    "products.unitAmountMinor", "products.totalAmountMinor", "products.warrantyMonths", "products.hasManual",
  ]).lean();
}

type Purchase = NonNullable<Awaited<ReturnType<typeof findPurchase>>>;
function minor(value: number | null | undefined): value is number {
  return value != null && Number.isSafeInteger(value) && value >= 0 && value <= 99_999_999;
}

function purchaseInvoice(order: Purchase) {
  const { amountMinor, currency, shippingAddress, invoiceIssuer } = order;
  const issuedAt = order.inventoryCommittedAt ?? order.createdAt;
  if (!issuedAt || !minor(amountMinor) || !amountMinor || !/^[a-z]{3}$/i.test(currency)) return null;

  // DAP quotes estimate import charges payable separately to the carrier.
  // Never claim those as collected tax or infer historical tax from current rates.
  const dap = order.deliveryTerms === "DAP";
  const shippingMinor = order.shippingMinor ?? 0;
  const dutyMinor = dap ? 0 : order.dutyMinor ?? 0;
  const taxMinor = dap ? null : order.taxMinor ?? null;
  if (!minor(shippingMinor) || !minor(dutyMinor) || (taxMinor !== null && !minor(taxMinor))) return null;

  let total = shippingMinor + dutyMinor + (taxMinor ?? 0);
  for (const item of order.products) {
    if (!minor(item.totalAmountMinor) || !minor(item.unitAmountMinor) ||
        item.unitAmountMinor * item.quantity !== item.totalAmountMinor) return null;
    total += item.totalAmountMinor;
  }
  if (!order.products.length || total !== amountMinor) return null;
  const taxInvoice = taxMinor !== null && invoiceIssuer?.name && invoiceIssuer.address && invoiceIssuer.taxId;
  return {
    number: (taxInvoice ? "HS-" : "RCPT-") + String(order._id).toUpperCase(),
    kind: taxInvoice ? "TAX_INVOICE" : "RECEIPT",
    issuedAt: issuedAt.toISOString(), currency: currency.toUpperCase(), scale: scaleFor(currency),
    amountMinor, shippingMinor, dutyMinor, taxMinor,
    issuerName: invoiceIssuer?.name, issuerAddress: invoiceIssuer?.address, issuerTaxId: invoiceIssuer?.taxId,
    buyerName: [order.recipientFirst, order.recipientLast].filter(Boolean).join(" ") || null,
    buyerAddress: [shippingAddress?.street, shippingAddress?.unit && "#" + shippingAddress.unit, shippingAddress?.city, shippingAddress?.state,
      shippingAddress?.postalCode, shippingAddress?.country].filter(Boolean).join(", ") || null,
    buyerEmail: order.checkoutEmail,
  };
}

export async function purchaseWallet(identity: Identity, orderId: string) {
  const order = await findPurchase(identity, orderId);
  if (!order) return null;
  return {
    orderId: String(order._id),
    invoice: purchaseInvoice(order),
    items: order.products.map(item => ({
      lineId: String(item._id), productId: item.productId?.toString(),
      title: item.title || String(item.productId ?? item._id), size: item.size, color: item.color,
      quantity: item.quantity, unitAmountMinor: item.unitAmountMinor, totalAmountMinor: item.totalAmountMinor,
      warrantyMonths: item.warrantyMonths,
      warrantyExpiresAt: warrantyExpiry(item.productType === "DIGITAL" ? order.inventoryCommittedAt : order.deliveredAt, item.warrantyMonths),
      hasManual: item.hasManual === true,
    })),
  };
}

export async function purchaseManual(identity: Identity, orderId: string, lineId: string) {
  const filter = purchaseFilter(identity, orderId);
  const id = objectId(lineId, "Order line");
  const order = await Order.findOne({ ...filter, "products._id": id })
    .select("products._id products.manualText").lean();
  const manual = order?.products.find(item => String(item._id) === id)?.manualText;
  if (!manual) throw new CustomError("Manual unavailable", 404);
  return manual;
}
