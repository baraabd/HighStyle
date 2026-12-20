import { type Identity, requireCustomer } from "../../Security/access";
import { changePlan, listPlans, options, reorder, subscribe, type ChangePlan, type Selection } from "../../Services/replenishment";

export = {
  Query: {
    replenishmentOptions: (_: unknown, { orderId }: { orderId: string }, context: Identity) =>
      options(requireCustomer(context), orderId),
    replenishmentPlans: (_: unknown, _args: unknown, context: Identity) => listPlans(requireCustomer(context)),
  },
  Mutation: {
    reorderItem: (_: unknown, args: Selection, context: Identity) => reorder(requireCustomer(context), args),
    subscribeItem: (_: unknown, args: Selection & { intervalDays: number }, context: Identity) =>
      subscribe(requireCustomer(context), args),
    changeReplenishment: (_: unknown, args: ChangePlan, context: Identity) =>
      changePlan(requireCustomer(context), args),
  },
};
