import { Types, type Model } from 'mongoose';
import { z } from 'zod';
import { phoneMatches, purchase, productId, validDestination } from '../address';
import { carrier, check, methodIdTemplate } from '../pricing';
import { decimal } from '../catalog/products';
import type { CreateOrder, SupplierCheckout, SupplierOrder, UploadLabel } from '../catalog/supplier';

const nonEmpty = z.string().trim().min(1).max(200);
const positive = z.number().int().positive();
export const tracking = z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{5,48}$/);

const orderContract = z.object({
  _id: z.instanceof(Types.ObjectId),
  bgOrderId: positive, bgProductId: positive, bgVariationId: z.number().int().nonnegative(),
  bgVendorId: positive, bgReturnable: z.boolean(), bgCostCents: positive,
  bgShippingCents: z.int().nonnegative(),
  bgMethodId: methodIdTemplate, carrier, ownLabel: z.boolean().default(false),
  bgHsCode: z.string().regex(/^\d{6,12}$/), bgInvoice: nonEmpty,
  recipientFirst: purchase.shape.firstName, recipientLast: purchase.shape.lastName, phone: purchase.shape.phone,
  checkoutEmail: z.email(), shortAddress: purchase.shape.shortAddress,
  shippingAddress: purchase.pick({ country: true, street: true, city: true, state: true, postalCode: true }),
  products: z.tuple([z.object({ productId: z.instanceof(Types.ObjectId), quantity: purchase.shape.quantity })]),
  dispatchAttempts: z.number().int().nonnegative(),
  externalOrderId: positive.optional(),
}).refine(row => validDestination(row.shippingAddress.country, row.shippingAddress.postalCode, row.shortAddress) &&
  phoneMatches(row.shippingAddress.country, row.phone));

export type Purchase = z.infer<typeof orderContract>;
type DispatchRow = Purchase & {
  dispatchLog?: string[]; dispatchStatus: string; dispatchClaim?: string; dispatchAfter?: Date; dispatchError?: string;
  supplierStatus?: string; trackingAfter?: Date; trackingClaim?: string; trackingError?: string; orderStatus: string;
  labelStatus?: string; labelTrackingNumber?: string; trackingNumber?: string; deliveredAt?: Date;
  paymentLive: boolean; paymentStatus: string; inventoryStatus: string; disputedAt?: Date; refundedAmountMinor: number;
};
export const orders: Model<DispatchRow> = require('../../Model/orderModel');

export function requireCondition(ok: unknown, message: string, code = 409): asserts ok {
  check(ok, message, code);
}
export function localId(value: string) {
  requireCondition(productId.safeParse(value).success, 'Invalid order identifier', 400);
  return new Types.ObjectId(value);
}
export function parsePurchase(value: unknown): Purchase {
  const result = orderContract.safeParse(value);
  requireCondition(result.success, 'Verify the order, invoice, HS code and destination');
  return result.data;
}

// Shopwoo v1 accepts shipping and lines. The commercial invoice, value and HS code
// remain in the order ledger for the warehouse instead of undocumented POST fields.
export function orderBody(order: Purchase): CreateOrder {
  const address = order.shippingAddress;
  return {
    order_id: order.bgOrderId,
    line_items: [{
      product_id: order.bgProductId, quantity: order.products[0].quantity,
      ...(order.bgVariationId ? { variation_id: order.bgVariationId } : {}),
    }],
    shipping: {
      first_name: order.recipientFirst, last_name: order.recipientLast, phone: order.phone,
      email: order.checkoutEmail, address_1: address.street,
      ...(order.shortAddress ? { address_2: order.shortAddress } : {}),
      city: address.city, state: address.state, postcode: address.postalCode, country: address.country,
    },
  };
}

export function matchesLine(order: Purchase, item: SupplierOrder['line_items'][number]) {
  return item.product_id === order.bgProductId && (item.variation_id ?? 0) === order.bgVariationId;
}

export function checkRemote(order: Purchase, result: SupplierOrder, id?: number) {
  const expected = orderBody(order).shipping;
  const [line] = result.line_items;
  const addressKeys = ['first_name', 'last_name', 'country', 'city', 'state', 'postcode', 'address_1', 'address_2', 'phone'] as const;
  const normalize = (value: string | null | undefined) => (value ?? '').trim().toLowerCase();
  requireCondition((id === undefined || result.id === id) &&
    (result.order_id == null || result.order_id === order.bgOrderId) &&
    result.line_items.length === 1 && line && matchesLine(order, line) &&
    line.quantity === order.products[0].quantity &&
    addressKeys.every(key => normalize(expected[key]) === normalize(result.shipping[key])),
    'Supplier order does not match the purchase');
}

export function methodId(order: Purchase) {
  requireCondition(order.externalOrderId, 'Supplier reference required');
  const id = order.bgMethodId.replaceAll('{order_id}', String(order.externalOrderId))
    .replaceAll('{vendor_id}', String(order.bgVendorId));
  requireCondition(/^[a-zA-Z0-9_:.-]{1,200}$/.test(id), 'Invalid shipping method reference');
  return id;
}

export function selectVendor(order: Purchase, checkout: SupplierCheckout) {
  const [vendor] = checkout.vendors;
  requireCondition(checkout.order_id === order.externalOrderId && checkout.vendors.length === 1 &&
    vendor?.id === order.bgVendorId, 'Supplier warehouse mismatch');
  const selected = methodId(order);
  const methods = vendor.methods.filter(item => item.id === selected);
  const [method] = methods;
  requireCondition(vendor.selected_method !== selected || vendor.own_label === order.ownLabel, 'Shipping label policy mismatch');
  requireCondition(methods.length === 1 && method.own_label === order.ownLabel && (!method.own_label || process.env.GULF_CUSTOM_LABELS_ENABLED === 'true'),
    'Shipping method unavailable');
  // Own-label freight is purchased separately. Only the supplier's own fee may be zero.
  const quotedCents = order.ownLabel ? 0 : order.bgShippingCents;
  // Until PATCH the checkout total belongs to the previously selected method.
  requireCondition(checkout.currency === 'EUR' && decimal.parse(method.cost) === quotedCents &&
    (vendor.selected_method !== selected || decimal.parse(checkout.totals.shipping) === quotedCents),
    'Supplier freight changed. Reconcile the quote before fulfillment.');
  return vendor;
}

export function labelBody(vendorId: number, number: string, company: string, data: string): UploadLabel {
  const parsedCarrier = carrier.safeParse(company);
  const parsedNumber = tracking.safeParse(number);
  requireCondition(parsedCarrier.success && parsedNumber.success, 'Invalid carrier or tracking number', 400);
  requireCondition(typeof data === 'string' && data.length <= 900000 && data.length % 4 === 0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(data), 'A base64 PDF under 675 KB is required', 400);
  const decoded = Buffer.from(data, 'base64');
  requireCondition(decoded.toString('base64') === data && decoded.subarray(0, 5).toString() === '%PDF-' &&
    decoded.subarray(-128).toString().trimEnd().endsWith('%%EOF'), 'Invalid label PDF', 400);
  return { vendor_ids: [vendorId], tracking_number: parsedNumber.data,
    shipping_company: parsedCarrier.data.toLowerCase(), file_name: 'shipping-label.pdf',
    file_type: 'application/pdf', file: data };
}
