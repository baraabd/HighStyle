import { getDirectiveValues, GraphQLIncludeDirective, GraphQLSkipDirective, type GraphQLResolveInfo, Kind } from "graphql";
import { returnDeadline } from "../../Domain/exchange";
import Order = require("../../Model/orderModel");
import CustomError = require("../../Utilities/CustomError");
import { type Identity, requireCustomer, objectId } from "../../Security/access";
import { createCheckout, type CheckoutInput } from "../../Services/checkout";
import { cancelCheckout } from "../../Services/reservationReconciliation";

import { walletBalanceMinor } from "../../Services/wallet";
import { checkoutRates } from "../../Services/checkoutRates";
import { editOrderAddress, addOrderItem, cancelPaidOrder } from "../../Services/orderGrace";

const summary = "_id editUntil parentOrder cancellationRequestedAt walletMinor bgOrderId cjCompanyId deliveredAt finalTotal currency inventoryStatus reservationExpiresAt paymentStatus orderStatus createdAt updatedAt";

// Keep fragments conservative. A detail field selected under an alias or by
// another merged field must remain available regardless of the list defaults.
function projection(info?: GraphQLResolveInfo) {
  const details = new Set<string>();
  if (!info) return summary + " products shippingAddress exchange";
  for (const field of info.fieldNodes) {
    for (const node of field.selectionSet?.selections ?? []) {
      if (node.kind !== Kind.FIELD) return summary + " products shippingAddress exchange";
      const name = node.name.value;
      if (name !== "products" && name !== "shippingAddress" && name !== "exchange") continue;
      if (getDirectiveValues(GraphQLIncludeDirective, node, info.variableValues)?.if === false ||
          getDirectiveValues(GraphQLSkipDirective, node, info.variableValues)?.if === true) continue;
      details.add(name);
    }
  }
  return [summary, ...details].join(" ");
}

type OrderDocument = InstanceType<typeof Order>;
type Reference = { orderId: string };
function orderResponse(order: OrderDocument, context: Identity) {
  return { ...order.toObject(), id: String(order._id), user: context.user };
}

export = {
  Order: {
    isCjSandbox: (row: Pick<OrderDocument, "cjCompanyId">) => Boolean(row.cjCompanyId),
    cjReturnUntil: (row: Pick<OrderDocument, "cjCompanyId" | "deliveredAt">) =>
      row.cjCompanyId && row.deliveredAt ? returnDeadline(row.deliveredAt).toISOString() : null,
    editUntil: (row: Pick<OrderDocument, "editUntil">) => row.editUntil?.toISOString() ?? null,
    cancellationRequestedAt: (row: Pick<OrderDocument, "cancellationRequestedAt">) => row.cancellationRequestedAt?.toISOString() ?? null,
    parentOrder: (row: Pick<OrderDocument, "parentOrder">) => row.parentOrder?.toString() ?? null,
  },
  Query: {
    walletBalanceMinor: (_: unknown, _args: unknown, context: Identity) => walletBalanceMinor(context),
    checkoutRates: () => checkoutRates(),
    GetMyOrder: async (_: unknown, { customerId, orderId }: { customerId: string; orderId?: string }, context: Identity, info?: GraphQLResolveInfo) => {
      const customer = requireCustomer(context, customerId);
      const filter = { customer, ...(orderId == null ? {} : { _id: objectId(orderId, "Order") }) };
      const orders = await Order.find(filter).select(projection(info)).sort({ createdAt: -1 }).limit(orderId == null ? 100 : 1).lean();
      return orders.map(order => ({ ...order, id: String(order._id), user: context.user }));
    },
  },
  Mutation: {
    AddOrder: (_: unknown, args: CheckoutInput, context: Identity) => createCheckout(args, context),
    startCartCheckout: (_: unknown, args: CheckoutInput, context: Identity) => createCheckout(args, context),
    editOrderAddress: async (_: unknown, args: Reference & { shippingAddress: unknown }, context: Identity) =>
      orderResponse(await editOrderAddress(args.orderId, args.shippingAddress, context), context),
    addOrderItem: (_: unknown, args: Parameters<typeof addOrderItem>[0], context: Identity) => addOrderItem(args, context),
    cancelPaidOrder: async (_: unknown, { orderId }: Reference, context: Identity) =>
      orderResponse(await cancelPaidOrder(orderId, context), context),
    cancelCheckout: async (_: unknown, { orderId }: Reference, context: Identity) =>
      orderResponse(await cancelCheckout(orderId, context), context),
    deleteOldPendingOrders: async () => {
      throw new CustomError("Orders are audit records and cannot be deleted through the public API", 403);
    },
  },
};
