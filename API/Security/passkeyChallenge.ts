import { createHash, randomBytes } from "node:crypto";
import mongoose = require("mongoose");
import CustomError = require("../Utilities/CustomError");

export const CEREMONY_MS = 120_000;
type Binding = { operation: "login" } | {
  operation: "enroll"; customerId: string; authVersion: number; handle: string;
};
type Challenge = {
  _id: string; challenge: string; origin: string; expiresAt: Date; binding: Binding;
};

const indexes = new WeakMap<NonNullable<typeof mongoose.connection.db>, Promise<string>>();
async function collection() {
  const db = mongoose.connection.db;
  if (!db) throw new CustomError("Passkeys unavailable", 503);
  // Only short-lived, opaque ceremony state. Durable credentials belong to Customer.
  const entries = db.collection<Challenge>("passkey_challenges");
  let ready = indexes.get(db);
  if (!ready) {
    const pending: Promise<string> = entries.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    indexes.set(db, pending);
    ready = pending;
  }
  try { await ready; }
  catch (error) { indexes.delete(db); throw error; }
  return entries;
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function startChallenge(origin: string, challenge: string, binding: Binding) {
  const token = randomBytes(32).toString("base64url");
  const entries = await collection();
  await entries.insertOne({ _id: digest(token), challenge, origin, binding, expiresAt: new Date(Date.now() + CEREMONY_MS) });
  return token;
}

export async function consumeChallenge(token: unknown, origin: string, operation: Binding["operation"]) {
  if (typeof token !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(token)) return null;
  const entries = await collection();
  // TTL cleanup is asynchronous. Check expiry and consume atomically, even when
  // a synced passkey always reports zero for its signature counter.
  return entries.findOneAndDelete({
    _id: digest(token), origin, "binding.operation": operation, expiresAt: { $gt: new Date() },
  }, { includeResultMetadata: false });
}
