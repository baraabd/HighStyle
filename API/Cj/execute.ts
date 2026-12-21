import { Types } from "mongoose";
import type { Redis } from "ioredis";
import { CjApiError, type CjClient } from "./client";
import { refreshCjCatalog, syncCjCatalog } from "./catalog";
import { assertDispatchOpen } from "./control";
import { fulfillOrder, reconcileOrder, simulateOrder } from "./fulfillment";
import { ledger } from "./fulfillmentLedger";
import { subscribe } from "./maintenance";
import { refundCjReturn } from "./paymentReturns";
import { notifyAudit } from "./slack";
import { enqueueCj, type CjTask } from "./tasks";
import { handleTracking } from "./tracking";
import Product = require("../Model/physicalProductModel");

export type TaskResult = { count?: number; variants?: number; totalPages?: number };
export type Execute = (task: CjTask) => Promise<TaskResult>;

export function processor(client: CjClient, redis: Redis): Execute {
  return async task => {
    const { company, payload, kind } = task;
    switch (kind) {
      case "fulfill":
        await assertDispatchOpen();
        try {
          await fulfillOrder(client, payload.orderId);
        } catch (error) {
          // A lost acknowledgement has already transferred ownership to the
          // read-only reconciler. Never redrive this as a failed order POST.
          if (!(error instanceof CjApiError && error.ambiguous) ||
            !await ledger().dispatch.findOne({ _id: payload.orderId, company, status: "RECONCILING" })) throw error;
        }
        break;
      case "refund":
        await refundCjReturn(payload.returnId);
        break;
      case "simulate":
        await simulateOrder(client, company, payload.orderId, payload.action, payload.trackingNumber, task._id, payload.expectedStatus);
        break;
      case "reconcile":
        await reconcileOrder(client, payload.orderId);
        break;
      case "alert":
        await notifyAudit(redis, payload.auditId);
        break;
      case "catalog": {
        const { products, variants, totalPages } = await syncCjCatalog(client, { ...payload, companyId: company });
        return { count: products, variants, totalPages };
      }
      case "subscribe":
        await subscribe(client, company, payload.pids);
        break;
      case "refresh":
        await refreshCjCatalog(client, company, payload);
        break;
      case "webhook": {
        const { topic, params } = payload;
        if (topic === "LOGISTIC" || topic === "ORDER") {
          await handleTracking(client, params);
          break;
        }
        // Coalesce all changed variants of one product, not one HTTP call per SKU.
        const scope = { company: new Types.ObjectId(company), cjVid: { $exists: true } };
        const ids = await Product.distinct("cjPid", params.pid ? { ...scope, cjPid: params.pid }
          : { ...scope, cjVid: { $in: params.vids ?? (params.vid ? [params.vid] : []) } });
        for (const pid of ids) {
          if (pid) await enqueueCj({ kind: "refresh", key: task._id + "-" + pid, payload: { pid } });
        }
        break;
      }
    }
    return {};
  };
}
