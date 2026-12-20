import Page = require("../../Model/pageModel");
import { companyId, type Identity } from "../../Security/access";
import { checkPermission } from "../../Utilities/permissionMiddleware";
import { companyFor, type ById } from "../support/collection";

type PageArgs = { input: { name: string; description: string; status?: boolean; metaTitle: string; metaDescription: string } };
const permitted = (action: string) => checkPermission({ module: "Pages", name: `${action} Pages` });
export = {
  Query: {
    getPage: (_: unknown, { id }: ById, ctx: Identity) => Page.findOne({ _id: id, company: companyId(ctx) }),
    listPages: (_: unknown, _args: unknown, ctx: Identity) => Page.find({ company: companyId(ctx) }),
  },
  Mutation: {
    createPage: permitted("Add")(async (_: unknown, { input }: PageArgs, ctx: Identity) =>
      Page.create({ ...input, company: (await companyFor(ctx))._id })),
    updatePage: permitted("Edit")((_: unknown, { id, input }: ById & PageArgs, ctx: Identity) =>
      Page.findOneAndUpdate({ _id: id, company: companyId(ctx) }, input, { returnDocument: "after", runValidators: true })),
    deletePage: permitted("Delete")((_: unknown, { id }: ById, ctx: Identity) => Page.findOneAndDelete({ _id: id, company: companyId(ctx) })),
  },
};
