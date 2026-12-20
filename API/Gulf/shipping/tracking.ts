import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { connection, type ClientSession, type Model, type Types } from 'mongoose';
import { BrandsGatewayClient } from '../catalog/supplier';
import { checkRemote, localId, orders, parsePurchase, requireCondition, type Purchase } from './contracts';
import { advanceShipment, parcelKey, parcels, type Shipment } from './parcels';

const shipments: Model<Shipment & { order: Types.ObjectId }> = require('../../Model/shipmentModel');
const products: Model<{ bgSold: number }> = require('../../Model/physicalProductModel');
const notices: Model<{
  _id: string; order: Types.ObjectId; trackingNumber: string; carrier: string; trackingStatus: string;
}> = require('../../Model/receiptOutboxModel');
const active = {
  dispatchStatus: 'SENT', orderStatus: { $in: ['PENDING', 'SHIPPED'] },
  externalOrderId: { $gt: 0 }, deliveredAt: null,
};
const pollInterval = 5 * 60_000;

async function observe(order: Types.ObjectId, parcel: ReturnType<typeof parcels>[number],
  known: Map<string, Shipment>, at: Date, session: ClientSession) {
  const key = { order, trackingNumber: parcel.trackingNumber, carrier: parcel.carrier };
  const id = parcelKey(parcel.carrier, parcel.trackingNumber);
  const existing = known.get(id);
  const next = advanceShipment(existing ?? null, parcel, at);
  if (!next) return;
  await shipments.updateOne(key, { $set: next }, { upsert: true, runValidators: true, session });
  known.set(id, { ...existing, ...next });
  const _id = ['tracking', order, id, next.observation].join(':');
  await notices.updateOne({ _id }, { $setOnInsert: { ...key, trackingStatus: next.status } },
    { upsert: true, session, setDefaultsOnInsert: true });
}

async function releaseSold(order: Purchase, session: ClientSession) {
  const [{ productId, quantity }] = order.products;
  const result = await products.updateOne({ _id: productId, bgSold: { $gte: quantity } },
    { $inc: { bgSold: -quantity, __v: 1 } }, { session });
  requireCondition(result.modifiedCount === 1, 'Warehouse allocation requires reconciliation');
}

@Injectable()
export class TrackingService {
  constructor(private readonly client: BrandsGatewayClient) {}

  async poll(): Promise<number> {
    const batch = await orders.find({
      ...active, $or: [{ trackingAfter: null }, { trackingAfter: { $lte: new Date() } }],
    }).sort({ trackingAfter: 1, _id: 1 }).limit(10).select('_id').lean();
    let count = 0;
    for (const row of batch) {
      if (await this.pollOrder(String(row._id), false)) count++;
    }
    return count;
  }

  async pollOrder(id: string, manual = true): Promise<boolean> {
    const claim = randomUUID();
    const _id = localId(id);
    const lock = await orders.findOneAndUpdate({
      _id, ...active, $or: [
        ...(manual ? [{ trackingClaim: null }] : []),
        { trackingAfter: null }, { trackingAfter: { $lte: new Date() } },
      ],
    }, { $set: { trackingClaim: claim, trackingAfter: new Date(Date.now() + pollInterval) } }, { returnDocument: 'after' }).lean();
    if (!lock) return false;
    try {
      const order = parsePurchase(lock);
      requireCondition(order.externalOrderId, 'Missing external reference');
      const remote = await this.client.getOrder(order.externalOrderId);
      checkRemote(order, remote, order.externalOrderId);
      const entries = parcels(order, remote);
      await this.record(order, claim, entries, remote.status, new Date());
      return true;
    } catch {
      await orders.updateOne({ _id, trackingClaim: claim },
        { $unset: { trackingClaim: 1 }, $set: { trackingError: 'VERIFY_TRACKING' } });
      return false;
    }
  }

  private async record(order: Purchase, claim: string, entries: ReturnType<typeof parcels>, supplierStatus: string, at: Date) {
    const owner = { _id: order._id, trackingClaim: claim, ...active };
    await connection.transaction(async session => {
      requireCondition(await orders.exists(owner).session(session), 'Tracking claim expired');
      // A polling response may omit earlier parcels. Read the full order once
      // in this transaction and merge only changes that actually advance it.
      const saved = await shipments.find({ order: order._id }).sort({ createdAt: 1, _id: 1 }).session(session).lean();
      const byId = new Map<string, Shipment>(saved.map(row => [parcelKey(row.carrier, row.trackingNumber), row]));
      for (const entry of entries) await observe(order._id, entry, byId, at, session);
      const known = [...byId.values()];
      const total = known.reduce((sum, parcel) => sum + parcel.quantity, 0);
      requireCondition(total <= order.products[0].quantity, 'Parcel allocation changed');
      const delivered = total === order.products[0].quantity && known.every(item => item.status === 'DELIVERED');
      const shipped = known.some(item => item.status !== 'LABEL_CREATED' && item.status !== 'EXCEPTION');
      if (delivered) await releaseSold(order, session);
      // A COMPLETED supplier order may only have a tracking number. The first
      // confirmed observation of the last delivered parcel starts the RMA clock.
      const result = await orders.updateOne(owner, {
        $set: {
          supplierStatus,
          ...(known[0] ? { trackingNumber: known[0].trackingNumber } : {}),
          ...(shipped ? { orderStatus: 'SHIPPED' } : {}),
          ...(delivered ? { orderStatus: 'DELIVERED', deliveredAt: at } : {}),
        },
        $unset: { trackingClaim: 1, trackingError: 1 },
      }, { session, runValidators: true });
      requireCondition(result.modifiedCount === 1, 'Tracking claim no longer valid');
    });
  }
}
