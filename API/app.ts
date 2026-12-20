"use strict";
import path = require("node:path");
import express = require("express");
import cors = require("cors");
import cookieParser = require("cookie-parser");
import mongoose = require("mongoose");
import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@as-integrations/express5";
import { unwrapResolverError } from "@apollo/server/errors";
import { makeExecutableSchema } from "@graphql-tools/schema";
import { GraphQLError, type GraphQLFormattedError, type ValidationContext, type OperationDefinitionNode, type SelectionSetNode } from "graphql";
import typeDefs = require("./GraphQL/TypeDef");
import resolvers = require("./GraphQL/Resolver");
import { passkeyRoutes } from "./Routes/passkeyRoutes";
import { buyerInsights } from "./Routes/buyerInsights";
import { registerCartRoutes } from "./Routes/cartRoute";
import { accountRoutes } from "./Routes/accountRoutes";
import { checkoutContext } from "./Routes/checkoutContext";
import paymentRoute = require("./Routes/paymentRoute");
import { authenticateUser } from "./Utilities/authUtils";
import { sessionSelection, sessionMatches } from "./Security/session";
import { allowedOrigins } from "./Security/http";
import { requireStaff } from "./Security/access";
import { releaseIdentity } from "./Security/paymentPolicy";

import type { Request, Response, NextFunction } from "express";
import type { Identity } from "./Security/access";

type SessionRequest = Request & { verifiedIdentity?: Identity };
function statusOf(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return;
  if ("statusCode" in error && typeof error.statusCode === "number") return error.statusCode;
  if ("status" in error && typeof error.status === "number") return error.status;
}
async function buildSchema() {
  const { default: Upload } = await import("graphql-upload/GraphQLUpload.mjs");
  return makeExecutableSchema({ typeDefs, resolvers: { ...resolvers, Upload } });
}
function queryBudget(context: ValidationContext) {
  return { OperationDefinition(operation: OperationDefinitionNode) {
    let count = 0;
    let exceeded = false;
    function walk(selectionSet: SelectionSetNode | undefined, depth: number, fragments = new Set<string>()) {
      for (const selection of selectionSet?.selections || []) {
        if (exceeded) return;
        if (selection.kind === "Field") {
          count++;
          if (depth >= 12 || count > 250) { exceeded = true; break; }
          walk(selection.selectionSet, depth + 1, fragments);
        } else if (selection.kind === "FragmentSpread") {
          const name = selection.name.value;
          if (!fragments.has(name)) walk(context.getFragment(name)?.selectionSet, depth, new Set([...fragments, name]));
        } else walk(selection.selectionSet, depth, fragments);
      }
    }
    walk(operation.selectionSet, 0);
    if (exceeded) context.reportError(new GraphQLError("Query exceeds the allowed complexity"));
  } };
}
function formatError(error: GraphQLFormattedError, originalError: unknown = error): GraphQLFormattedError {
  const status = statusOf(unwrapResolverError(originalError)) ?? 500;
  const codes: Record<number, string> = { 400: "BAD_USER_INPUT", 401: "UNAUTHENTICATED", 403: "FORBIDDEN", 404: "NOT_FOUND", 409: "CONFLICT", 429: "RATE_LIMITED", 503: "SERVICE_UNAVAILABLE" };
  const known = codes[status] || ["GRAPHQL_VALIDATION_FAILED", "GRAPHQL_PARSE_FAILED", "BAD_USER_INPUT"].includes(String(error.extensions?.code));
  return { message: known ? error.message : "Internal server error", path: error.path, extensions: { code: codes[status] || (known ? error.extensions?.code : "INTERNAL_SERVER_ERROR") } };
}
async function requestIdentity(req: SessionRequest): Promise<Identity> {
  if (req.verifiedIdentity) return req.verifiedIdentity;
  const selected = sessionSelection(req);
  const identity = await authenticateUser(selected.token);
  return { ...(sessionMatches(identity, selected.realm) ? identity : { userId: null, user: null, principalType: null }), clientRealm: selected.realm };
}

async function createApp() {
  const { default: graphqlUploadExpress } = await import("graphql-upload/graphqlUploadExpress.mjs");
  const app = express();
  app.disable("x-powered-by");
  const trustedHops = Number(process.env.TRUST_PROXY_HOPS || 0);
  if (!Number.isInteger(trustedHops) || trustedHops < 0 || trustedHops > 5) throw new Error("Invalid TRUST_PROXY_HOPS");
  app.set("trust proxy", trustedHops);
  app.use((_req, res, next) => { res.setHeader("X-Content-Type-Options", "nosniff"); res.setHeader("Referrer-Policy", "no-referrer"); next(); });
  app.get("/health/live", (_, res) => res.json({ status: "alive" }));
  app.get("/health/ready", (_, res) => res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({ status: mongoose.connection.readyState === 1 ? "ready" : "not-ready" }));
  app.get("/health/release", (_, res) => {
    res.setHeader("Cache-Control", "no-store");
    const ready = mongoose.connection.readyState === 1;
    res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "not-ready", ...releaseIdentity() });
  });
  // Stripe uses server-to-server requests and the original signed bytes.
  app.use(paymentRoute);
  app.post("/webhook/tap", express.json({ limit: "128kb" }), async (req, res) => {
    if (process.env.GULF_ENABLED !== "true" || process.env.GULF_TAP_ENABLED !== "true") return res.sendStatus(404);
    try {
      const { tap } = await (require("./Gulf") as typeof import("./Gulf")).services();
      await tap.webhook(req.body, req.get("hashstring") ?? "");
      res.status(200).json({ received: true });
    } catch (error) {
      const code = statusOf(error);
      res.sendStatus(code === 400 || code === 409 ? code : 503);
    }
  });
  const origins = allowedOrigins();
  app.use(cors({ credentials: true, origin(origin, callback) {
    if (!origin || origins.has(origin)) return callback(null, true);
    callback(Object.assign(new Error("Origin is not allowed"), { statusCode: 403 }));
  } }));
  app.use(cookieParser());

  // Apply the same origin and content-type policy before any storefront body parser.
  app.use(["/passkeys", "/checkout-context", "/storefront/cart", "/account", "/buyer-insights"], (req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (process.env.HIGHSTYLE_MAISON_ENABLED !== "true") return res.sendStatus(404);
    if (req.method !== "GET" && req.method !== "HEAD") {
      if (!origins.has(req.get("Origin") ?? "")) return res.sendStatus(403);
      if (!req.is("application/json")) return res.sendStatus(415);
    }
    next();
  });
  app.use("/passkeys", express.json({ limit: "32kb" }), passkeyRoutes(requestIdentity));
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: false, limit: "1mb" }));
  app.get("/buyer-insights/:id", buyerInsights);
  app.use("/checkout-context", checkoutContext(requestIdentity));
  app.use("/account", accountRoutes(requestIdentity));
  registerCartRoutes(app, requestIdentity);
  app.use("/uploads", (_, res, next) => { res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox"); next(); }, express.static(path.resolve(__dirname, "../uploads"), { dotfiles: "deny" }));
  app.use("/graphql", (req: SessionRequest, _res, next) => {
    if (!req.is("multipart/form-data")) return next();
    requestIdentity(req).then(identity => { requireStaff(identity); req.verifiedIdentity = identity; next(); }).catch(next);
  }, graphqlUploadExpress({ maxFileSize: 8 * 1024 * 1024, maxFiles: 5 }));
  const server = new ApolloServer({
    schema: await buildSchema(), csrfPrevention: true, introspection: process.env.NODE_ENV !== "production", validationRules: [queryBudget],
    formatError,
  });
  await server.start();
  app.use("/graphql", expressMiddleware(server, { context: async ({ req, res }) => ({ ...await requestIdentity(req), res, ip: req.ip }) }));
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    const status = statusOf(error) ?? 500;
    res.status(status >= 400 && status < 600 ? status : 500).json({ message: status < 500 && error instanceof Error ? error.message : "Service unavailable" });
  });
  return { app, server };
}
export { createApp, buildSchema, formatError, queryBudget };
