import { Router, type Request, type Response } from "express";
import bcrypt = require("bcryptjs");
import { z } from "zod";
import Customer = require("../Model/customerModel");
import { requireCustomer, type Identity } from "../Security/access";
import { createAttemptLimiter } from "../Security/http";
import { CEREMONY_MS, consumeChallenge, startChallenge } from "../Security/passkeyChallenge";
import { loadPasskeyProvider, passkeyOrigin, type PasskeyProvider } from "../Security/passkeyProvider";
import { issueSession } from "../Security/session";
import CustomError = require("../Utilities/CustomError");

type Identify = (req: Request) => Promise<Identity>;
type Context = { origin: string; rpID: string; provider: PasskeyProvider };
function ceremonyCookie(origin: string) {
  const secure = origin.startsWith("https:");
  const name = (secure ? "__Host-" : "") + "hs_passkey_challenge";
  const options = { httpOnly: true, secure, sameSite: "strict", path: "/" } as const;
  return { name, options };
}
const identifier = z.string().regex(/^[A-Za-z0-9_-]+$/).max(2048);
const response = z.looseObject({
  type: z.literal("public-key"), id: identifier, rawId: identifier,
  response: z.looseObject({ userHandle: identifier.nullish() }),
}).refine(value => value.id === value.rawId);
const stepUp = z.object({ password: z.string().min(1).max(128) });

function denied(): never {
  throw new CustomError("Passkey verification failed", 401);
}

async function verifyPassword(id: string, input: unknown) {
  const values = stepUp.safeParse(input);
  if (!values.success || Buffer.byteLength(values.data.password) > 72) return denied();
  const customer = await Customer.findById(id).select("+passkey");
  if (!customer || !await bcrypt.compare(values.data.password, customer.password)) return denied();
  return customer;
}

async function begin(req: Request, res: Response, ctx: Context, customerId?: string) {
  const { provider, origin, rpID } = ctx;
  const base = { rpID, timeout: CEREMONY_MS };
  const cookie = ceremonyCookie(origin);
  if (customerId) {
    const customer = await verifyPassword(customerId, req.body);
    if (customer.passkey) throw new CustomError("Remove your existing passkey first", 409);
    const options = await provider.generateRegistrationOptions({
      ...base, rpName: "HighStyle", userName: customer.email, attestationType: "none",
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    const token = await startChallenge(origin, options.challenge, {
      operation: "enroll", customerId, authVersion: customer.authVersion ?? 0, handle: options.user.id,
    });
    return res.cookie(cookie.name, token, { ...cookie.options, maxAge: CEREMONY_MS }).json(options);
  }
  const options = await provider.generateAuthenticationOptions({ ...base, userVerification: "required" });
  const token = await startChallenge(origin, options.challenge, { operation: "login" });
  return res.cookie(cookie.name, token, { ...cookie.options, maxAge: CEREMONY_MS }).json(options);
}

async function finish(req: Request, res: Response, ctx: Context, customerId?: string) {
  const { provider, origin, rpID } = ctx;
  const cookie = ceremonyCookie(origin);
  const item = await consumeChallenge(req.cookies?.[cookie.name], origin, customerId ? "enroll" : "login");
  res.clearCookie(cookie.name, cookie.options);
  const parsed = response.safeParse(req.body);
  if (!item || !parsed.success) return denied();
  const expected = {
    response: parsed.data, expectedOrigin: origin, expectedRPID: rpID,
    expectedChallenge: item.challenge, requireUserVerification: true,
  } as const;

  if (item.binding.operation === "enroll") {
    const { handle, authVersion } = item.binding;
    if (item.binding.customerId !== customerId) return denied();
    const verification = await provider.verifyRegistrationResponse(expected).catch(denied);
    const info = verification.registrationInfo;
    if (!verification.verified || !info?.userVerified || info.credential.id !== parsed.data.id) return denied();
    const { id, publicKey, counter } = info.credential;
    const saved = await Customer.updateOne({
      _id: customerId, authVersion, "passkey.id": { $exists: false },
    }, {
      $set: { passkey: { id, handle, publicKey: Buffer.from(publicKey).toString("base64url"), counter } },
    }, { runValidators: true });
    if (saved.matchedCount !== 1) return denied();
    return res.json({ enrolled: true });
  }

  const account = await Customer.findOne({ "passkey.id": parsed.data.id }).select("+passkey");
  const passkey = account?.passkey;
  if (!account || !passkey || passkey.handle !== parsed.data.response.userHandle) return denied();
  const verification = await provider.verifyAuthenticationResponse({
    ...expected, credential: {
      id: passkey.id, publicKey: new Uint8Array(Buffer.from(passkey.publicKey, "base64url")), counter: passkey.counter,
    },
  }).catch(denied);
  if (!verification.verified || !verification.authenticationInfo.userVerified) return denied();
  const { newCounter } = verification.authenticationInfo;
  const updated = await Customer.updateOne({
    _id: account._id, authVersion: account.authVersion ?? 0,
    "passkey.id": passkey.id, "passkey.counter": passkey.counter,
  }, { $set: { "passkey.counter": newCounter } }, { runValidators: true });
  if (updated.matchedCount !== 1) return denied();
  issueSession({ res }, "customer", account, true);
  return res.json({ signedIn: true });
}

async function revoke(req: Request, res: Response, id: string) {
  const account = await verifyPassword(id, req.body);
  if (!account.passkey) return denied();
  const customer = await Customer.findOneAndUpdate({
    _id: id, authVersion: account.authVersion ?? 0, "passkey.id": account.passkey.id,
  }, { $unset: { passkey: 1 }, $inc: { authVersion: 1 } }, { returnDocument: "after" });
  if (!customer) return denied();
  issueSession({ res }, "customer", customer, true);
  return res.json({ enrolled: false });
}

export function passkeyRoutes(identify: Identify, load = loadPasskeyProvider) {
  const routes = Router();
  const limit = createAttemptLimiter({ limit: 30, windowMs: 5 * 60_000 });
  const stepUpLimit = createAttemptLimiter({ limit: 6 });
  let provider: ReturnType<typeof load> | undefined;
  routes.post("/:action", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const { action } = req.params;
    const origin = passkeyOrigin();
    const unavailable = () => action === "status" ? res.json({ available: false }) : res.sendStatus(404);
    if (!origin) return unavailable();
    if (req.get("origin") !== origin.origin || req.get("x-highstyle-client") !== "storefront" ||
        !req.is("application/json")) return res.sendStatus(403);
    const verifier = await (provider ??= load());
    if (!verifier) return unavailable();
    if (action === "status") return res.json({ available: true });
    const ctx = { ...origin, provider: verifier };
    const ip = req.ip ?? "unknown";
    limit(ip);
    if (action === "login") return begin(req, res, ctx);
    if (action === "authenticate") return finish(req, res, ctx);
    const id = requireCustomer(await identify(req));
    if (action === "settings") {
      const enrolled = Boolean(await Customer.exists({ _id: id, "passkey.id": { $exists: true } }));
      return res.json({ enrolled });
    }
    if (action === "enroll" || action === "remove") stepUpLimit(id);
    if (action === "enroll") return begin(req, res, ctx, id);
    if (action === "register") return finish(req, res, ctx, id);
    if (action === "remove") return revoke(req, res, id);
    return res.sendStatus(404);
  });
  return routes;
}
