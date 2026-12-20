import { requireCustomer, requirePlatformAdmin, type Identity } from "../../Security/access";
import { readTracking, changeTracking, type StageInput } from "../../Services/orderTracking";
import type { WindowInput } from "../../Domain/delivery";

type OrderId = { orderId: string };
type Revision = OrderId & { revision: number };

export = {
  Query: {
    orderTracking(_: unknown, { orderId }: OrderId, context: Identity) {
      return readTracking(orderId, requireCustomer(context));
    },
    manageOrderTracking(_: unknown, { orderId }: OrderId, context: Identity) {
      requirePlatformAdmin(context);
      return readTracking(orderId);
    },
  },
  Mutation: {
    rescheduleDelivery(_: unknown, args: Revision & { slotId: string }, context: Identity) {
      return changeTracking(args.orderId, args.revision, { customer: requireCustomer(context), slotId: args.slotId });
    },
    setDeliveryWindows(_: unknown, args: Revision & { windows: WindowInput[] }, context: Identity) {
      requirePlatformAdmin(context);
      return changeTracking(args.orderId, args.revision, { windows: args.windows });
    },
    recordParcelStage(_: unknown, args: Revision & StageInput, context: Identity) {
      requirePlatformAdmin(context);
      return changeTracking(args.orderId, args.revision, args);
    },
  },
};
