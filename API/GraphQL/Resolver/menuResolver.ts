import Menu = require("../../Model/menuModel");
import CustomError = require("../../Utilities/CustomError");
import { companyId, type Identity } from "../../Security/access";
import { checkPermission } from "../../Utilities/permissionMiddleware";
import { companyFor, type ById } from "../support/collection";

type MenuFields = { name: string; isCouponEnabled: boolean };
const permitted = (action: string) => checkPermission({ module: "Menus", name: `${action} Menus` });
export = {
  Query: {
    menus: (_: unknown, _args: unknown, ctx: Identity) => Menu.find({ company: companyId(ctx) }),
    menu: (_: unknown, { id }: ById, ctx: Identity) => Menu.findOne({ _id: id, company: companyId(ctx) }),
  },
  Mutation: {
    createMenu: permitted("Add")(async (_: unknown, { name, isCouponEnabled }: MenuFields, ctx: Identity) =>
      Menu.create({ name, isCouponEnabled, company: (await companyFor(ctx))._id })),
    updateMenu: permitted("Edit")(async (_: unknown, { id, name, isCouponEnabled }: ById & Partial<MenuFields>, ctx: Identity) => {
      const menu = await Menu.findOneAndUpdate({ _id: id, company: companyId(ctx) }, { name, isCouponEnabled }, { returnDocument: "after", runValidators: true });
      if (!menu) throw new CustomError("Menu not found", 404);
      return menu;
    }),
    deleteMenu: permitted("Delete")(async (_: unknown, { id }: ById, ctx: Identity) => {
      const result = await Menu.deleteOne({ _id: id, company: companyId(ctx) });
      return result.deletedCount === 1;
    }),
  },
};
