import { randomUUID } from "node:crypto";
import { connection } from "mongoose";
import CustomError = require("../Utilities/CustomError");
import { cjCompanyId } from "./access";
import { cjDatabase, DeferCjTask, enqueueCj } from "./tasks";

type State = { _id: string; paused: boolean; reason: string; revision: number };
type Audit = {
  _id: string; company: string; actor: string; paused: boolean; reason: string; createdAt: Date;
  source: "ADMIN" | "SLACK"; revision: number;
};
export const audits = () => cjDatabase().collection<Audit>("cj_audit");
const states = () => cjDatabase().collection<State>("cj_control");

export async function initializeControl(company: string) {
  await states().updateOne({ _id: company }, { $setOnInsert: { paused: false, reason: "", revision: 0 } }, { upsert: true });
  await audits().createIndex({ company: 1, createdAt: -1 });
}

export async function dispatchState(company: string) {
  const state = await states().findOne({ _id: company }, { timeoutMS: 450 });
  if (!state) throw new CustomError("CJ control state unavailable", 503);
  return state;
}

// A Redis restart cannot clear a pause. Never read a cached open value before dispatch.
export async function assertDispatchOpen() {
  if ((await dispatchState(cjCompanyId())).paused) throw new DeferCjTask(60_000);
}

export async function changePause(input: {
  actor: string; paused: boolean; reason: string; source: Audit["source"];
  requestId?: string; revision?: number;
}) {
  const company = cjCompanyId();
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 240 || /[\x00-\x1f]/.test(reason)) throw new CustomError("Invalid pause reason", 400);
  const _id = input.requestId ?? randomUUID();
  return connection.transaction(async session => {
    const previous = await audits().findOne({ _id, company }, { session });
    if (previous) return previous._id;
    const state = await states().findOne({ _id: company }, { session });
    if (!state) throw new CustomError("Missing CJ controls", 503);
    if (input.revision !== undefined && state.revision !== input.revision) throw new CustomError("Stale CJ action", 409);
    if (state.paused === input.paused) return null;
    const revision = state.revision + 1;
    const update = await states().updateOne({ _id: company, revision: state.revision },
      { $set: { paused: input.paused, reason, revision } }, { session });
    if (!update.modifiedCount) throw new CustomError("Conflicting CJ action", 409);
    await audits().insertOne({ _id, company, source: input.source, actor: input.actor,
      paused: input.paused, reason, createdAt: new Date(), revision }, { session });
    if (process.env.SLACK_WEBHOOK_URL) await enqueueCj({ kind: "alert", key: _id, payload: { auditId: _id } }, session);
    return _id;
  });
}
