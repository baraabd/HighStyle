import { randomUUID } from "node:crypto";
import { z } from "zod";
import { tracking } from "../../Domain/shipment";
import { type Identity } from "../../Security/access";
import { createAttemptLimiter } from "../../Security/http";
import CustomError = require("../../Utilities/CustomError");
import { requireCjAdmin } from "../../Cj/access";
import { cjCatalogRequest } from "../../Cj/catalogPolicy";
import { changePause, dispatchState } from "../../Cj/control";
import { enqueueCj, tasks, taskCounts, type TaskInput } from "../../Cj/tasks";
import { fulfillmentOverview, ledger } from "../../Cj/fulfillmentLedger";
import { cjReturnQueries, cjReturnMutations } from "../../Cj/paymentGraph";

const limit = createAttemptLimiter({ limit: 30, windowMs: 60_000 });
const simulation = z.object({
  expectedStatus: z.string().max(20), orderId: z.string().regex(/^[a-f0-9]{24}$/), action: z.enum(["PAY", "ADVANCE", "TRACK"]),
  trackingNumber: tracking.nullish(),
});

async function submit(input: TaskInput) {
  try {
    return await enqueueCj(input);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === 11000) {
      throw new CustomError("Operation in progress", 409);
    }
    throw error;
  }
}

async function overview(_: unknown, _args: unknown, ctx: Identity) {
  const { companyId: company } = requireCjAdmin(ctx);
  const [state, counts, recent, simulations, summary] = await Promise.all([
    dispatchState(company), taskCounts(company),
    tasks().find({ company, kind: "catalog" }).sort({ createdAt: -1 }).limit(12).toArray(),
    tasks().find({ company, kind: "simulate", exclusive: { $exists: true } }).limit(100).toArray(),
    fulfillmentOverview(company),
  ]);
  const pending = new Map(simulations.flatMap(task => task.kind === "simulate" ?
    [[task.payload.orderId, task.payload.action] as const] : []));
  return {
    ...counts, revision: state.revision, paused: state.paused, reason: state.reason || null, attempts: summary.attempts,
    orders: summary.orders.map(order => ({ ...order, pendingAction: pending.get(order.orderId) })),
    runs: recent.flatMap(t => t.kind === "catalog" ? [{
      id: t._id, status: t.status, country: t.payload.countryCode, keyword: t.payload.keyword,
      page: t.payload.page, variants: t.variants ?? 0, count: t.count ?? 0, totalPages: t.totalPages, errorCode: t.errorCode, updatedAt: t.updatedAt.toISOString(),
    }] : []),
  };
}

export = {
  PhysicalProduct: { cjSyncedAt: (product: { cjSyncedAt?: Date | null }) => product.cjSyncedAt?.toISOString() },
  Query: { ...cjReturnQueries, cjOperations: overview },
  Mutation: {
    ...cjReturnMutations,
    syncCjCatalog(_: unknown, args: { country: string; keyword: string; page: number; trending: boolean; markupBps: number }, ctx: Identity) {
      const { staffId } = requireCjAdmin(ctx);
      limit(staffId);
      const { country, ...filters } = args;
      const selection = cjCatalogRequest.safeParse({ ...filters, countryCode: country });
      if (!selection.success) throw new CustomError("Invalid catalog parameters", 400);
      return submit({ kind: "catalog", key: randomUUID(), payload: selection.data });
    },
    async setCjPause(_: unknown, args: { revision: number; paused: boolean; reason: string }, ctx: Identity) {
      const { staffId } = requireCjAdmin(ctx);
      await changePause({ source: "ADMIN", actor: staffId, revision: args.revision, paused: args.paused, reason: args.reason });
      return true;
    },
    async simulateCjOrder(_: unknown, args: unknown, ctx: Identity) {
      const { staffId, companyId } = requireCjAdmin(ctx);
      limit(staffId);
      const input = simulation.safeParse(args);
      if (!input.success || (input.data.action === "TRACK") !== Boolean(input.data.trackingNumber)) {
        throw new CustomError("Invalid simulation parameters", 400);
      }
      const { orderId, action, trackingNumber, expectedStatus } = input.data;
      const dispatch = await ledger().dispatch.findOne({ _id: orderId, company: companyId });
      if (!dispatch?.cjOrderId) throw new CustomError("Sandbox order not found", 404);
      if (dispatch.status !== expectedStatus) throw new CustomError("Stale sandbox action", 409);
      if (action === "PAY" ? dispatch.status !== "UNPAID" :
        !["PENDING", "PROCESSING", "SHIPPED", "DELIVERED"].includes(dispatch.status)) {
        throw new CustomError("Invalid simulation stage", 409);
      }
      return submit({ kind: "simulate", key: randomUUID(), payload: { orderId, action, expectedStatus, trackingNumber: trackingNumber ?? undefined } });
    },
  },
};
