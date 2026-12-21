import Order = require("../Model/orderModel");
import Transaction = require("../Model/transactionModel");
import PaymentEvent = require("../Model/paymentEventModel");
import { tracking } from "../Domain/shipment";
import { CjApiError, type CjClient } from "./client";
import { assertDispatchOpen } from "./control";
import { DeferCjTask } from "./tasks";
import { CjOrders, type CjOrderInput } from "./orders";
import { attempt, currentCompany, ledger, stages, type Dispatch, type Simulation } from "./fulfillmentLedger";
import { nextStep, sandboxOrder, supplierStage } from "./fulfillmentPolicy";
import { recover } from "./tracking";

export { ensureFulfillmentIndexes, dueReconciliations, fulfillmentOverview } from "./fulfillmentLedger";
export { reconcileOrder } from "./tracking";

type Transport = Pick<CjClient, "get" | "post">;
const durable = { writeConcern: { w: "majority" } } as const;
const lease = 5 * 60_000;
const maxAttempts = 5;

function eligible(orderId: string, company: string) {
  return {
    _id: orderId, cjCompanyId: company, paymentProvider: "STRIPE", checkoutLive: false, paymentLive: false,
    paymentStatus: "PAID", inventoryStatus: "COMMITTED", orderStatus: "PENDING", refundedAmountMinor: 0,
    walletMinor: 0, disputedAt: null, cancellationRequestedAt: null, canceledAt: null, bgOrderId: null,
  } as const;
}

async function paidOrder(orderId: string, company: string) {
  const purchase = await Order.findOne(eligible(orderId, company))
    .select("shippingAddress.country products transaction customer paymentIntentId amountMinor currency editUntil").lean();
  if (!purchase?.transaction || !purchase.paymentIntentId || !purchase.amountMinor || !purchase.customer) {
    throw new CjApiError("CJ order is not eligible", 409);
  }
  if (purchase.editUntil && purchase.editUntil.getTime() > Date.now()) {
    throw new DeferCjTask(purchase.editUntil.getTime() - Date.now());
  }
  const [event, charge] = await Promise.all([
    PaymentEvent.exists({ order: purchase._id, type: { $in: ["checkout.session.completed", "checkout.session.async_payment_succeeded"] } }),
    Transaction.exists({
      _id: purchase.transaction, order: purchase._id, user: purchase.customer, transactionId: purchase.paymentIntentId,
      paymentGateway: "Stripe", transactionStatus: "SUCCESSFUL", amountMinor: purchase.amountMinor, currency: purchase.currency,
    }),
  ]);
  if (!event || !charge) throw new CjApiError("Missing Stripe checkout confirmation", 409);
  return sandboxOrder(orderId, company, purchase.shippingAddress?.country ?? "",
    purchase.products.map(line => ({
      cjVid: line.cjVid, cjCountryCode: line.cjCountryCode, cjCompanyId: String(line.cjCompanyId),
      productType: line.productType, quantity: line.quantity,
    })));
}

// An in-flight POST is never reclaimed for another POST, including after process death.
// Only explicit rejections can re-enter RETRY. A lost acknowledgement is recovered by GET.
async function claim(orderId: string, company: string, input: CjOrderInput) {
  const { dispatch } = ledger();
  const updatedAt = new Date();
  try {
    return await dispatch.findOneAndUpdate({
      _id: orderId, company, status: "RETRY", cjOrderId: { $exists: false }, attemptNo: { $lt: maxAttempts },
    }, {
      $setOnInsert: { orderNumber: input.orderNumber, attempts: [], checks: 0,
        quantity: input.products.reduce((count, item) => count + item.quantity, 0) },
      $inc: { attemptNo: 1, revision: 1 },
      $set: { status: "SENDING", updatedAt, nextCheckAt: new Date(updatedAt.getTime() + lease) },
    }, { upsert: true, returnDocument: "after", ...durable });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === 11000 &&
        await dispatch.findOne({ _id: orderId, company })) return null;
    throw error;
  }
}

function ownership(row: Dispatch) {
  return { _id: row._id, company: row.company, revision: row.revision, status: "SENDING" as const };
}

async function rejected(row: Dispatch, cause: unknown): Promise<never> {
  const { dispatch } = ledger();
  if (cause instanceof DeferCjTask) {
    await dispatch.updateOne(ownership(row), {
      $set: { status: "RETRY", updatedAt: new Date() }, $inc: { attemptNo: -1 }, $unset: { nextCheckAt: 1 },
    }, durable);
    throw cause;
  }
  const error = cause instanceof CjApiError ? cause : new CjApiError("CJ result unknown", 0, undefined, false, true);
  const retry = !error.ambiguous && error.isTransient && row.attemptNo < maxAttempts;
  const entry = attempt(row, error.ambiguous ? "RECONCILING" : retry ? "FAILED_TRANSIENT" : "FAILED_PERMANENT", error);
  await dispatch.updateOne(ownership(row), {
    $push: { attempts: entry }, $inc: { revision: 1 },
    $set: { status: error.ambiguous ? "RECONCILING" : retry ? "RETRY" : "FAILED", updatedAt: new Date(),
      ...(error.ambiguous && { nextCheckAt: new Date(Date.now() + 30_000) }) },
    ...(!error.ambiguous && { $unset: { nextCheckAt: 1 } }),
  }, durable);
  throw new CjApiError("CJ submission unsuccessful", error.statusCode, error.cjCode, retry, error.ambiguous);
}

export async function fulfillOrder(client: Transport, orderId: string) {
  const company = currentCompany();
  const { dispatch } = ledger();
  const prior = await dispatch.findOne({ _id: orderId, company });
  const service = new CjOrders(client);
  if (prior && prior.status !== "RETRY") {
    if (prior.status === "RECONCILING" || prior.status === "SENDING") await recover(service, prior);
    return;
  }
  const input = await paidOrder(orderId, company);
  await assertDispatchOpen();
  const row = await claim(orderId, company, input);
  if (!row) return;
  const cjOrderId = await service.create(input, async () => {
    // Re-check after freight quotation, rate limiting and token renewal.
    if (!await Order.exists(eligible(orderId, company)) ||
        !await dispatch.findOne({ ...ownership(row), nextCheckAt: { $gt: new Date() } })) {
      throw new CjApiError("CJ dispatch preconditions changed", 409);
    }
    await assertDispatchOpen();
  }).catch(error => rejected(row, error));
  const saved = await dispatch.findOneAndUpdate(ownership(row), {
    $set: { cjOrderId, status: "RECONCILING", updatedAt: new Date(), nextCheckAt: new Date() },
    $push: { attempts: attempt(row, "SUCCESS") }, $inc: { revision: 1 },
  }, { returnDocument: "after", ...durable });
  if (saved) await recover(service, saved);
}

async function simulationCommand(row: Dispatch, action: Simulation["action"], number: string | undefined, id: string, expectedStatus?: string) {
  const { simulations } = ledger();
  const existing = await simulations.findOne({ _id: id });
  if (existing) {
    if (existing.orderId !== row._id || existing.company !== row.company || existing.action !== action ||
        existing.trackingNumber !== number) throw new CjApiError("CJ action conflict", 409);
    return existing;
  }
  const stage = stages.find(value => value === row.status);
  if (!stage || (expectedStatus !== undefined && expectedStatus !== stage) || stage === "CLOSED" || (action === "PAY") !== (stage === "UNPAID")) {
    throw new CjApiError("CJ action unavailable", 409);
  }
  const command: Simulation = {
    _id: id, orderId: row._id, company: row.company, createdAt: new Date(), action,
    ...(action === "ADVANCE" && { target: nextStep(stage) }),
    ...(number && { trackingNumber: number }),
  };
  // Persist the exact target. Redelivery of ADVANCE must never mean "the next
  // stage after whatever happened on the previous attempt".
  await simulations.insertOne(command, durable);
  return command;
}

export async function simulateOrder(client: Transport, company: string, orderId: string,
  action: Simulation["action"], trackNumber: string | undefined, operationId: string, expectedStatus?: string) {
  if (company !== currentCompany() || !operationId || !["PAY", "ADVANCE", "TRACK"].includes(action)) {
    throw new CjApiError("CJ action unavailable", 403);
  }
  const number = action === "TRACK" ? tracking.safeParse(trackNumber) : null;
  if (number && !number.success) throw new CjApiError("Invalid tracking number", 400);
  const row = await ledger().dispatch.findOne({ _id: orderId, company });
  if (!row?.cjOrderId) throw new CjApiError("CJ order unavailable", 404);
  const service = new CjOrders(client);
  const command = await simulationCommand(row, action, number?.data, operationId, expectedStatus);
  const detail = await service.get(row.cjOrderId);
  if (detail.orderNumber !== row.orderNumber) throw new CjApiError("CJ simulation identity mismatch", 409);
  const stage = supplierStage(detail);
  if (stage === row.status) {
    if (action === "PAY" && stage === "UNPAID") await service.simulatePay(row.cjOrderId);
    if (command.target && stage !== "CLOSED" && stage !== "UNPAID" && command.target === nextStep(stage)) {
      await service.updateStatus(row.cjOrderId, command.target);
    }
    if (command.trackingNumber && stage !== "CLOSED" && stage !== "UNPAID" && command.trackingNumber !== detail.trackNumber) {
      await service.updateTrackNumber(row.cjOrderId, command.trackingNumber);
    }
  }
  await recover(service, row);
}
