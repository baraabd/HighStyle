import { getDirectiveValues, GraphQLIncludeDirective, GraphQLSkipDirective, type GraphQLResolveInfo, Kind } from "graphql";
import Order = require("../../Model/orderModel");
import CustomError = require("../../Utilities/CustomError");
import { type Identity, requireCustomer, objectId } from "../../Security/access";
import { createCheckout, type CheckoutInput } from "../../Services/checkout";
import { cancelCheckout } from "../../Services/reservationReconciliation";

const summary = "_id bgOrderId finalTotal currency inventoryStatus reservationExpiresAt paymentStatus orderStatus createdAt updatedAt";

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

export = {
  Query: {
    GetMyOrder: async (_: unknown, { customerId, orderId }: { customerId: string; orderId?: string }, context: Identity, info?: GraphQLResolveInfo) => {
      const customer = requireCustomer(context, customerId);
      const filter = { customer, ...(orderId == null ? {} : { _id: objectId(orderId, "Order") }) };
      const orders = await Order.find(filter).select(projection(info)).sort({ createdAt: -1 }).limit(orderId == null ? 100 : 1).lean();
      return orders.map(order => ({ ...order, id: String(order._id), user: context.user }));
    },
  },
  Mutation: {
    AddOrder: (_: unknown, args: CheckoutInput, context: Identity) => createCheckout(args, context),
    cancelCheckout: async (_: unknown, { orderId }: { orderId: string }, context: Identity) => {
      const order = await cancelCheckout(orderId, context);
      return { ...order.toObject(), id: String(order._id), user: context.user };
    },
    deleteOldPendingOrders: async () => {
      throw new CustomError("Orders are audit records and cannot be deleted through the public API", 403);
    },
  },
};
