import { connection, type ClientSession } from "mongoose";
import Shipment = require("../../Model/shipmentModel");
import Order = require("../../Model/orderModel");
import Transaction = require("../../Model/transactionModel");
import CustomError = require("../../Utilities/CustomError");
import { objectId } from "../../Security/access";
import { fulfillmentOnHold } from "../../Services/gracePolicy";
import { canTransitionOrder, type OrderStatus, type PaymentStatus } from "../../Domain/commerceContracts";
import { readPage, type ById, type PageArgs } from "../support/collection";

type ChangeOrder = { orderId: string; orderStatus: OrderStatus; paymentStatus: PaymentStatus };
type CustomerFields = { _id: unknown; email: string; firstname: string; lastname: string; guestEmail?: string | null };
type CustomerJoin = { customer?: CustomerFields | null };
type OrderRow = CustomerJoin & {
  _id: unknown;
  recipientFirst?: string | null;
  recipientLast?: string | null;
  shippingAddress?: { street?: string | null; unit?: string | null } | null;
};
type OrderJoin = { order?: OrderRow | null };
const customerFields = "firstname lastname email guestEmail";
const orderFields = { path: "order", populate: { path: "customer", select: customerFields } };
const disabled = async () => { throw new CustomError("Financial state changes require the payment workflow", 403); };

function orderView(row: OrderRow | null) {
  if (!row) return null;
  const customer = row.customer;
  if (!customer?._id || !customer.email) throw new CustomError("Legacy order requires customer-data reconciliation", 409);
  // The staff invoice and delivery views still consume a single street line.
  // Keep the address stored on the order separate for future customer edits.
  const address = row.shippingAddress;
  const unit = address?.unit?.trim();
  const shippingAddress = unit && address?.street && !address.street.endsWith("#" + unit)
    ? { ...address, street: address.street + ", #" + unit }
    : address;
  return {
    ...row, id: String(row._id), shippingAddress,
    user: {
      id: String(customer._id), email: customer.guestEmail ?? customer.email,
      firstname: row.recipientFirst || customer.firstname,
      lastname: row.recipientLast || customer.lastname,
    },
  };
}
function transactionView(row: OrderJoin & { _id: unknown }) {
  return { ...row, id: String(row._id), order: orderView(row.order ?? null) };
}

export = {
  Query: {
    getOrderById: async (_: unknown, { id }: ById) =>
      orderView(await Order.findById(objectId(id)).lean().populate<CustomerJoin>("customer", customerFields)),
    getAllOrders: async (_: unknown, args: PageArgs) => {
      const query = Order.find().sort({ createdAt: -1 }).lean().populate<CustomerJoin>("customer", customerFields);
      const { rows, ...page } = await readPage(args, query, Order.countDocuments());
      return { orders: rows.map(orderView), ...page };
    },
    getTransactionById: async (_: unknown, { id }: ById) => {
      const item = await Transaction.findById(objectId(id)).lean().populate<OrderJoin>(orderFields);
      return item ? transactionView(item) : null;
    },
    getAllTransactions: async (_: unknown, args: PageArgs) => {
      const query = Transaction.find().sort({ createdAt: -1 }).lean().populate<OrderJoin>(orderFields);
      const { rows, ...page } = await readPage(args, query, Transaction.countDocuments());
      return { transactions: rows.map(transactionView), ...page };
    },
  },
  Mutation: {
    createOrder: disabled,
    updateTransactionStatus: disabled,
    updateOrderStatus: async (_: unknown, { orderId, orderStatus, paymentStatus }: ChangeOrder) => {
      const order = await Order.findById(objectId(orderId));
      if (!order) throw new CustomError("Order not found", 404);
      if (order.bgOrderId || order.cjCompanyId) throw new CustomError("Supplier orders use verified tracking", 409);
      if (fulfillmentOnHold(order, new Date())) {
        throw new CustomError("Customer edits or cancellation are still pending", 409);
      }
      if (paymentStatus !== order.paymentStatus) throw new CustomError("Payment status cannot be changed manually", 403);
      if (!canTransitionOrder(order.orderStatus, orderStatus)) throw new CustomError("Invalid fulfillment transition", 409);
      if (orderStatus === "SHIPPED" && !["PAID", "CASH_ON_DELIVERY"].includes(order.paymentStatus)) throw new CustomError("Payment is required before shipment", 409);
      if (orderStatus === "CANCELED" && ["PAID", "PARTIALLY_REFUNDED"].includes(order.paymentStatus)) throw new CustomError("Reconcile/refund the payment before cancellation", 409);
      if (orderStatus === "CANCELED" && order.inventoryStatus === "RESERVED") throw new CustomError("Cancel the Stripe checkout through the reservation workflow before changing fulfillment", 409);
      const current = {
        _id: order._id, orderStatus: order.orderStatus, paymentStatus: order.paymentStatus,
        ...(order.editUntil && { editUntil: order.editUntil, cancellationRequestedAt: { $exists: false } }),
      };
      const changed = order.orderStatus !== orderStatus;
      const at = new Date();
      const fields = {
        orderStatus,
        ...(changed && orderStatus === "SHIPPED" ? { shippedAt: at } : {}),
        ...(changed && orderStatus === "DELIVERED" ? { deliveredAt: at } : {}),
        ...(changed && orderStatus === "CANCELED" ? { canceledAt: at } : {}),
      };
      const save = (session?: ClientSession) => Order.findOneAndUpdate(
        current,
        { $set: fields }, { returnDocument: "after", runValidators: true, session },
      ).populate<CustomerJoin>("customer", customerFields);
      // One delivery transition closes any local parcel and starts the return clock.
      // Same-state requests must never extend the return or warranty period.
      const updated = !fields.deliveredAt ? await save() : await connection.transaction(async session => {
        const saved = await save(session);
        if (saved) {
          await Shipment.updateMany({ order: order._id, status: { $ne: "DELIVERED" } },
            { $set: { status: "DELIVERED", deliveredAt: at }, $inc: { observation: 1 } }, { session, runValidators: true });
        }
        return saved;
      });
      if (!updated) throw new CustomError("Order changed; refresh and retry", 409);
      return orderView(updated.toObject ? updated.toObject() : updated);
    },
  },
};
