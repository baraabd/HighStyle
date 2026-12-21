import { cjDatabase } from "./tasks";
import { cjCompanyId } from "./access";

const signals = () => cjDatabase().collection<{ _id: string; company: string; at: Date }>("cj_workers");
export async function heartbeat(company: string, roles: readonly string[]) {
  const at = new Date();
  await signals().bulkWrite(roles.map(role => ({
    updateOne: { filter: { _id: company + "-" + role }, update: { $set: { at, company } }, upsert: true },
  })));
}

export async function workersReady() {
  const company = cjCompanyId();
  return await signals().countDocuments({ company,
    _id: { $in: ["fulfillment", "webhooks", "monitor"].map(role => company + "-" + role) },
    at: { $gt: new Date(Date.now() - 135_000) } }, { timeoutMS: 1000 }) === 3;
}
