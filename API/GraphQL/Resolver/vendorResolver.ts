import bcrypt = require("bcryptjs");
import CustomError = require("../../Utilities/CustomError");
import Vendor = require("../../Model/vendorModel");
import { deleteImageFromStorage } from "../../Security/storage";
import { companyId, type Identity } from "../../Security/access";
import { checkPermission } from "../../Utilities/permissionMiddleware";
import { companyFor, readPage, type ById, type PageArgs } from "../support/collection";
import { accountImage, accountPermissions } from "../support/accounts";

type VendorInput = { name: string; email: string; businessType: "Physical" | "Digital"; contactNumber: string; address: string };
type NewVendor = { input: VendorInput; logo?: unknown; password: string; permissions: string[] };
type ChangeVendor = ById & Partial<Omit<NewVendor, "input">> & { input?: Partial<VendorInput> };
const permitted = (action: string) => checkPermission({ module: "Vendors", name: `${action} Vendors` });

export = {
  Query: {
    vendorById: (_: unknown, { vendorId }: { vendorId: string }, ctx: Identity) =>
      Vendor.findOne({ _id: vendorId, company: companyId(ctx) }).select("-password"),
    vendors: async (_: unknown, args: PageArgs, ctx: Identity) => {
      const filter = { company: companyId(ctx) };
      const { rows, ...page } = await readPage(args, Vendor.find(filter).select("-password"), Vendor.countDocuments(filter));
      return { vendors: rows, ...page, perPage: args.limit ?? 10 };
    },
  },
  Mutation: {
    createVendor: permitted("Add")(async (_: unknown, { input, logo, password, permissions }: NewVendor, ctx: Identity) => {
      const company = await companyFor(ctx);
      if (await Vendor.exists({ email: input.email })) throw new CustomError("Vendor already exists with this email", 400);
      return Vendor.create({
        ...input, permissions: await accountPermissions(permissions, "Vendor"), company: company._id, status: "Active",
        password: await bcrypt.hash(password, 10),
        logo: logo ? await accountImage(logo, company.name, "vendors") : null,
      });
    }),
    updateVendor: permitted("Edit")(async (_: unknown, { id, input, logo, password, permissions }: ChangeVendor, ctx: Identity) => {
      const company = await companyFor(ctx);
      if (permissions && !permissions.length) throw new CustomError("Permissions cannot be empty", 400);
      const changes = {
        ...input,
        ...(permissions && { permissions: await accountPermissions(permissions, "Vendor") }),
        ...(password && { password: await bcrypt.hash(password, 10) }),
        ...(logo ? { logo: await accountImage(logo, company.name, "vendors") } : {}),
      };
      const updated = await Vendor.findOneAndUpdate({ _id: id, company: company._id }, changes, { returnDocument: "after", runValidators: true });
      if (!updated) throw new CustomError("Vendor not found", 404);
      return updated;
    }),
    deleteVendor: permitted("Delete")(async (_: unknown, { id }: ById, ctx: Identity) => {
      const vendor = await Vendor.findOneAndDelete({ _id: id, company: companyId(ctx) });
      if (!vendor) throw new CustomError("Vendor not found", 404);
      if (vendor.logo) await deleteImageFromStorage(vendor.logo);
      return { message: "Vendor successfully deleted.", success: true };
    }),
  },
};
