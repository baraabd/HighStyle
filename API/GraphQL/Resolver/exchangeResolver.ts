import { requireCustomer, requirePlatformAdmin, type Identity } from "../../Security/access";
import { exchangeOptions, requestInstantExchange, receiveExchangeReturn } from "../../Services/exchange";

export = {
  Query: {
    exchangeOptions: (_: unknown, { orderId }: { orderId: string }, context: Identity) =>
      exchangeOptions(requireCustomer(context), orderId),
  },
  Mutation: {
    requestInstantExchange: (_: unknown, { input }: { input: unknown }, context: Identity) =>
      requestInstantExchange(requireCustomer(context), input),
    receiveExchangeReturn: (_: unknown, { replacementOrderId }: { replacementOrderId: string }, context: Identity) => {
      requirePlatformAdmin(context);
      return receiveExchangeReturn(context.userId, replacementOrderId);
    },
  },
  ExchangeReturn: {
    deadline: (item: { deadline: Date }) => item.deadline.toISOString(),
    receivedAt: (item: { receivedAt?: Date }) => item.receivedAt?.toISOString(),
  },
};
