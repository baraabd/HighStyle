import Coupon = require("../../Model/couponModel");
import CustomError = require("../../Utilities/CustomError");
import { checkPermission } from "../../Utilities/permissionMiddleware";
import { readPage, type ById, type Paged } from "../support/collection";

type CouponArgs = {
  input: {
    name: string; code: string; startDate: string; endDate: string;
    quantity: number; discountType: "percentage" | "fixed"; discountValue: number;
    allowFreeShipping?: boolean; minSpend?: number; maxSpend?: number; restrictionProducts?: string[];
    usageLimit?: number; perCustomerLimit?: number; statusActive?: boolean;
  };
};
export = {
  Query: {
    getAllCoupons: async (_: unknown, { pagination }: Paged) => {
      try {
        const { rows, totalCount, ...page } = await readPage(pagination, Coupon.find(), Coupon.countDocuments());
        return { coupons: rows, total: totalCount, ...page };
      } catch {
        throw new CustomError("Failed to fetch coupons", 500);
      }
    },
    getCouponByID: async (_: unknown, { id }: ById) => {
      try { return await Coupon.findById(id); }
      catch { throw new CustomError("Coupon not found", 404); }
    },
  },
  Mutation: {
    createCoupon: checkPermission({ module: "Coupons", name: "Add Coupons" })(
      (_: unknown, { input }: CouponArgs) => Coupon.create(input)),
    deleteCoupons: checkPermission({ module: "Coupons", name: "Delete Coupons" })(
      async (_: unknown, { ids }: { ids: string[] }) => (await Coupon.deleteMany({ _id: { $in: ids } })).deletedCount > 0),
    updateCoupon: checkPermission({ module: "Coupons", name: "Edit Coupons" })(
      async (_: unknown, { id, input }: ById & CouponArgs) => {
        const updated = await Coupon.findByIdAndUpdate(id, input, { returnDocument: "after", runValidators: true });
        if (!updated) throw new CustomError("Coupon not found", 404);
        return updated;
      }),
  },
};
