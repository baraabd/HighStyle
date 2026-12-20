import { checkoutBottlenecks } from "../../Services/checkoutFunnel";
import { publishProductPage, type Publication } from "../../Services/publishProductPage";
import { stockExceptionResolvers } from "../../Services/stockExceptions";
import { checkPermission } from "../../Utilities/permissionMiddleware";
import type { Identity } from "../../Security/access";

const viewSales = checkPermission({ module: "Sales", name: "View Sales" });
const editProducts = checkPermission({ module: "Products", name: "Edit Products" });

export = {
  PhysicalProduct: { pageRevision: (row: { __v?: number }) => row.__v ?? 0 },
  Query: {
    ...stockExceptionResolvers.Query,
    checkoutBottlenecks: viewSales((_: unknown, _args: unknown, context: Identity) => checkoutBottlenecks(context)),
  },
  Mutation: {
    ...stockExceptionResolvers.Mutation,
    publishProductPage: editProducts((_: unknown, args: Publication, context: Identity) => publishProductPage(args, context)),
  },
};
