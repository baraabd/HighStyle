import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { BrandsGatewayClient, SupplierRejected, SupplierShortage, type SupplierOrder } from '../catalog/supplier';
import {
  checkRemote, methodId, localId, labelBody, orderBody, orders, parsePurchase, requireCondition,
  selectVendor, type Purchase,
} from './contracts';

const payable = {
  bgOrderId: { $exists: true }, paymentLive: true, paymentStatus: 'PAID', inventoryStatus: 'COMMITTED',
  orderStatus: 'PENDING', disputedAt: null, refundedAmountMinor: 0,
};
const queued = {
  ...payable, 'products.shortageAt': { $exists: false }, dispatchStatus: { $in: ['PENDING', 'RETRY'] }, externalOrderId: null,
};
const leaseMs = 5 * 60_000;
const due = () => ({
  dispatchAttempts: { $lt: 5 }, $or: [{ dispatchAfter: null }, { dispatchAfter: { $lte: new Date() } }],
});

// Keep a bounded, atomic record of transition times and codes. Never persist
// addresses, provider responses, labels or credentials in the event stream.
function logEntry(status: string) {
  return { dispatchLog: { $each: [new Date().toISOString() + ' ' + status], $slice: -100 } };
}

function assertEnabled() {
  requireCondition(process.env.GULF_DISPATCH_ENABLED === 'true', 'Supplier dispatch is disabled', 503);
}

@Injectable()
export class OrderDispatchService {
  constructor(private readonly client: BrandsGatewayClient) {}

  async dispatchPending(): Promise<number> {
    if (process.env.GULF_DISPATCH_ENABLED !== 'true') return 0;
    // A worker might have died after sending the POST. Never lease that job again.
    await orders.updateMany({ dispatchStatus: 'SENDING', dispatchAfter: { $lte: new Date() } },
      { $set: { dispatchStatus: 'REVIEW', dispatchError: 'UNCONFIRMED_POST' },
        $unset: { dispatchClaim: 1 }, $push: logEntry('LEASE_EXPIRED') });
    const batch = await orders.find({ ...queued, ...due() })
      .sort({ dispatchAfter: 1, _id: 1 }).limit(5).select('_id').lean();
    let count = 0;
    for (const row of batch) {
      if (await this.send(String(row._id), true)) count++;
    }
    return count;
  }

  async retry(id: string): Promise<boolean> {
    assertEnabled();
    const row = await orders.findOne({ _id: localId(id), ...payable, dispatchStatus: 'SENT' }).lean();
    if (row) return row.dispatchError ? this.selectMethod(parsePurchase(row)) : true;
    return this.send(id, false);
  }

  private async send(id: string, automatic: boolean): Promise<boolean> {
    const claim = randomUUID();
    const _id = localId(id);
    const row = await orders.findOneAndUpdate({
      _id, ...queued, ...(automatic ? due() : {}),
    }, {
      $set: { dispatchClaim: claim, dispatchStatus: 'SENDING', dispatchAfter: new Date(Date.now() + leaseMs) },
      $inc: { dispatchAttempts: 1 }, $push: logEntry('SENDING'),
    }, { returnDocument: 'after' }).lean();
    if (!row) return false;
    const owner = { _id, dispatchClaim: claim, dispatchStatus: 'SENDING' };
    let posted = false;
    try {
      const order = parsePurchase(row);
      await this.client.recheck(order.bgProductId, order.bgVariationId, order.products[0].quantity, order.bgCostCents, order);
      requireCondition(await orders.exists({ ...owner, ...payable, dispatchAfter: { $gt: new Date() } }),
        'Order no longer eligible for dispatch');
      posted = true;
      const remote = await this.client.createOrder(orderBody(order));
      checkRemote(order, remote);
      return await this.attach(order, remote, owner);
    } catch (error) {
      const unsafe = posted && !(error instanceof SupplierRejected);
      // Gulf purchases have exactly one line. Hold automatic retries until the
      // operator confirms that the originally purchased SKU can ship again.
      const shortage = !posted && error instanceof SupplierShortage;
      const failure = shortage ? 'OUT_OF_STOCK' : unsafe ? 'UNCONFIRMED_POST' : posted ? 'SUPPLIER_REJECTED' : 'PREFLIGHT_FAILED';
      await orders.updateOne(owner, {
        $set: {
          ...(shortage ? { 'products.0.shortageAt': new Date() } : {}),
          dispatchStatus: unsafe ? 'REVIEW' : 'RETRY',
          dispatchError: failure,
          dispatchAfter: new Date(Date.now() + 60_000 * 2 ** Math.min(row.dispatchAttempts, 6)),
        },
        $unset: { dispatchClaim: 1 }, $push: logEntry(failure),
      });
      return false;
    }
  }

  async reconcile(id: string, externalId: number): Promise<boolean> {
    assertEnabled();
    requireCondition(Number.isSafeInteger(externalId) && externalId > 0, 'Invalid supplier identifier', 400);
    const filter = { ...payable, _id: localId(id), dispatchStatus: 'REVIEW', externalOrderId: null };
    const order = parsePurchase(await orders.findOne(filter).lean());
    const remote = await this.client.getOrder(externalId);
    checkRemote(order, remote, externalId);
    return this.attach(order, remote, filter);
  }

  private async attach(order: Purchase, remote: SupplierOrder, owner: { dispatchStatus: string }): Promise<boolean> {
    // Persist the external reference before a checkout change. A configuration
    // failure can resume from GET checkout-options without ever repeating POST.
    const link = await orders.updateOne(owner, {
      $set: {
        dispatchStatus: 'SENT', externalOrderId: remote.id, supplierStatus: remote.status,
        dispatchError: 'VERIFY_METHOD', trackingAfter: new Date(),
      }, $unset: { dispatchClaim: 1, dispatchAfter: 1 },
      $push: logEntry(owner.dispatchStatus === 'REVIEW' ? 'RECONCILED' : 'SENT'),
    });
    if (link.modifiedCount !== 1) return false;
    return this.selectMethod({ ...order, externalOrderId: remote.id });
  }

  private async selectMethod(order: Purchase): Promise<boolean> {
    const id = order.externalOrderId;
    requireCondition(id, 'Missing supplier reference');
    const filter = { _id: order._id, ...payable, externalOrderId: id, dispatchStatus: 'SENT' };
    const claim = randomUUID();
    const lock = await orders.findOneAndUpdate({
      ...filter, $or: [{ dispatchClaim: null }, { dispatchAfter: { $lte: new Date() } }],
    }, { $set: { dispatchClaim: claim, dispatchAfter: new Date(Date.now() + leaseMs) } });
    if (!lock) return false;
    const owner = { _id: order._id, dispatchClaim: claim };
    const eligible = () => ({ ...filter, ...owner, dispatchAfter: { $gt: new Date() } });
    try {
      const target = methodId(order);
      const checkout = await this.client.getCheckout(id);
      const vendor = selectVendor(order, checkout);
      if (vendor.selected_method !== target) {
        requireCondition(checkout.editable, 'Supplier shipping method is locked');
        requireCondition(await orders.exists(eligible()), 'Order no longer eligible for dispatch');
        const updated = await this.client.patchCheckout(id, order.bgVendorId, target);
        requireCondition(selectVendor(order, updated).selected_method === target, 'Supplier did not select the quoted method');
      }
      const result = await orders.updateOne(eligible(), {
        $push: logEntry('METHOD_SELECTED'),
        $unset: { dispatchClaim: 1, dispatchAfter: 1, dispatchError: 1 },
      });
      if (result.modifiedCount === 1) return true;
    } catch {
      // Preserve the external order ID even after an ambiguous PATCH.
    }
    await orders.updateOne(owner, {
      $push: logEntry('VERIFY_METHOD'), $set: { dispatchError: 'VERIFY_METHOD' },
      $unset: { dispatchClaim: 1, dispatchAfter: 1 },
    });
    return false;
  }

  async uploadLabel(id: string, number: string, company: string, pdf: string): Promise<boolean> {
    assertEnabled();
    requireCondition(process.env.GULF_CUSTOM_LABELS_ENABLED === 'true', 'Custom labels disabled', 403);
    const filter = { _id: localId(id), ...payable, dispatchStatus: 'SENT', dispatchError: null, trackingNumber: null };
    const order = parsePurchase(await orders.findOne(filter).lean());
    const external = order.externalOrderId;
    requireCondition(external && order.ownLabel && order.carrier === company, 'Label does not match the order');
    const body = labelBody(order.bgVendorId, number, company, pdf);
    const vendor = selectVendor(order, await this.client.getCheckout(external));
    requireCondition(vendor.selected_method === methodId(order) && vendor.own_label, 'Order does not accept a custom label');
    const tracking = body.tracking_number;
    if (vendor.labels.length) {
      requireCondition(vendor.labels.some(item => item.tracking_number === tracking &&
        item.shipping_company.toLowerCase() === body.shipping_company), 'Warehouse already has another label');
      await orders.updateOne({ ...filter, labelStatus: { $ne: 'SENT' } },
        { $set: { labelStatus: 'SENT', labelTrackingNumber: tracking }, $push: logEntry('LABEL_RECONCILED') });
      return true;
    }
    const job = await orders.findOneAndUpdate({ ...filter, labelStatus: { $in: [null, 'RETRY'] } },
      { $set: { labelStatus: 'SENDING', labelTrackingNumber: tracking }, $push: logEntry('LABEL_SENDING') });
    if (!job) return false;
    let status = 'SENT';
    try {
      await this.client.uploadLabel(external, body);
    } catch (error) {
      status = error instanceof SupplierRejected ? 'RETRY' : 'REVIEW';
    }
    await orders.updateOne({ _id: order._id, labelStatus: 'SENDING', labelTrackingNumber: tracking },
      { $set: { labelStatus: status }, $push: logEntry('LABEL_' + status) });
    return status === 'SENT';
  }
}
