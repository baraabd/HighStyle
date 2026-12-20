import { trackingUrl } from './link';
import type { SupplierOrder } from '../catalog/supplier';
import { matchesLine, requireCondition, tracking, type Purchase } from './contracts';

import { type Status, type Parcel } from '../../Domain/shipment';
export { advanceShipment, type Shipment } from '../../Domain/shipment';

const stage: ReadonlyMap<string, Status> = new Map([
  ['not_processed', 'LABEL_CREATED'], ['pending', 'LABEL_CREATED'], ['info_received', 'LABEL_CREATED'],
  ['picked_up', 'PICKED_UP'], ['in_transit', 'IN_TRANSIT'], ['customs_clearance', 'CUSTOMS_CLEARANCE'],
  ['out_for_delivery', 'OUT_FOR_DELIVERY'], ['available_for_pickup', 'EXCEPTION'],
  ['failed_attempt', 'EXCEPTION'], ['exception', 'EXCEPTION'], ['delivered', 'DELIVERED'],
]);

type Carrier = Parameters<typeof trackingUrl>[0];
function toCarrier(name: string): Carrier {
  const clean = name.trim().toUpperCase();
  if (/^DHL( EXPRESS)?$/.test(clean)) return 'DHL';
  if (/^FEDEX( EXPRESS)?$/.test(clean)) return 'FEDEX';
  if (clean === 'UPS') return 'UPS';
  throw new Error('Unsupported carrier');
}

export function parcelKey(carrier: Carrier, trackingNumber: string) {
  return carrier + ':' + trackingNumber;
}

export function parcels(order: Purchase, remote: SupplierOrder): Parcel[] {
  const parcels: Parcel[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const info of remote.tracking_info) {
    if (info.status === 'dont_process') continue;
    const carrier = toCarrier(info.company);
    const status = stage.get(info.status);
    const trackingNumber = tracking.parse(info.number);
    const key = parcelKey(carrier, trackingNumber);
    requireCondition(status && !seen.has(key) && info.vendor_id === order.bgVendorId, 'Invalid parcel data');
    seen.add(key);
    requireCondition(info.line_items.every(item => matchesLine(order, item)), 'Parcel belongs to another order');
    const quantity = info.line_items.reduce((sum, item) => sum + item.quantity, 0);
    total += quantity;
    requireCondition(quantity > 0 && total <= order.products[0].quantity, 'Unexpected parcel quantity');
    parcels.push({
      trackingNumber, trackingUrl: trackingUrl(carrier, trackingNumber),
      carrier, quantity, status,
    });
  }
  return parcels;
}
