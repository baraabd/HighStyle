"use strict";
require("dotenv").config();
import mongoose = require("mongoose");
import { createServer } from "node:http";
import DatabaseConnection = require("./Config/DataBase");
import { startReplenishments } from "./Services/replenishmentWorker";
import Replenishment = require("./Model/replenishmentModel");
import { createApp } from "./app";
import { resolveListenHost } from "./Security/listenAddress";

async function startServer() {
  if (!process.env.JWT_SECRET || (process.env.NODE_ENV === "production" && process.env.JWT_SECRET.length < 32)) throw new Error("A strong JWT_SECRET is required");
  require("./Security/paymentPolicy").paymentPolicy();
  if (process.env.CJ_ENABLED === "true") (require("./Cj/access") as typeof import("./Cj/access")).sandboxSettings();
  const port = Number(process.env.PORT || 2024);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  const host = resolveListenHost(process.env);
  await DatabaseConnection();
  const db = mongoose.connection.db;
  if (!db) throw new Error("Missing database connection");
  const hello = await db.admin().command({ hello: 1 });
  if (process.env.PAYMENTS_ENABLED === "true") {
    if (!hello.setName && hello.msg !== "isdbgrid") throw new Error("Payments require MongoDB transactions (replica set or sharded cluster)");
    if (!process.env.FRONTEND_URL) throw new Error("FRONTEND_URL is required for checkout");
    const tap = process.env.GULF_ENABLED === "true" && process.env.GULF_TAP_ENABLED === "true";
    if (tap) require("./Gulf/tap/client").config();
    if (!tap || process.env.STRIPE_SECRET_KEY || process.env.STRIPE_WEBHOOK_SECRET) {
      if (!process.env.STRIPE_WEBHOOK_SECRET) throw new Error("STRIPE_WEBHOOK_SECRET is required for checkout");
      require("./Services/stripeClient").getStripe();
    }
  }
  await Promise.all([Replenishment.init(), require("./Model/cartModel").init(), require("./Model/orderModel").init(), require("./Model/transactionModel").init(), require("./Model/paymentEventModel").init(), require("./Model/receiptOutboxModel").init()]);
  let stopGulf: (() => Promise<void>) | undefined;
  if (process.env.GULF_ENABLED === "true") {
    if (!hello.setName && hello.msg !== "isdbgrid") throw new Error("Gulf commerce requires MongoDB transactions");
    await Promise.all(["physicalProduct", "shipment", "returnRequest", "syncRun"].map(name => require("./Model/" + name + "Model").init()));
    stopGulf = await require("./Gulf").startWorkers();
  }
  if (process.env.CJ_ENABLED === "true") await (require("./Cj/initialize") as typeof import("./Cj/initialize")).prepareCj();
  const { app, server } = await createApp();
  const http = createServer(app);
  await new Promise<void>((resolve, reject) => { http.once("error", reject); http.listen({ port, host }, resolve); });
  const stopReplenishments = hello.setName || hello.msg === "isdbgrid" ? startReplenishments() : undefined;
  let receiptTimer: NodeJS.Timeout | undefined;
  const transporter = require("./Services/mailTransport").createMailTransport();
  if (transporter) {
    let busy = false;
    receiptTimer = setInterval(async () => {
      if (busy) return;
      busy = true;
      try { await require("./Services/receiptOutbox").dispatchReceipts(transporter); }
      catch (error) { console.error("Receipt dispatcher failed", error instanceof Error && "code" in error ? error.code : "UNAVAILABLE"); }
      finally { busy = false; }
    }, 15000);
    receiptTimer.unref();
  }
  let reservationTimer: NodeJS.Timeout | undefined;
  if (process.env.PAYMENTS_ENABLED === "true") {
    const { processGraceRefunds }: typeof import("./Services/graceRefunds") = require("./Services/graceRefunds");
    let reconciling = false;
    const reconcile = async () => {
      if (reconciling) return;
      reconciling = true;
      try {
        await Promise.all([
          require("./Services/reservationReconciliation").reconcileReservations({ limit: 20 }),
          processGraceRefunds(),
        ]);
      }
      catch (error) { console.error("Inventory reconciliation failed", error instanceof Error && "code" in error ? error.code : "UNAVAILABLE"); }
      finally { reconciling = false; }
    };
    reservationTimer = setInterval(reconcile, 60000);
    reservationTimer.unref();
    void reconcile();
  }
  async function stop() {
    clearInterval(receiptTimer);
    clearInterval(reservationTimer);
    await new Promise<void>((resolve, reject) => http.close(error => error ? reject(error) : resolve()));
    await server.stop();
    await stopReplenishments?.();
    await stopGulf?.();
    await mongoose.disconnect();
  }
  process.once("SIGTERM", () => { stop().catch(() => { process.exitCode = 1; }); });
  process.once("SIGINT", () => { stop().catch(() => { process.exitCode = 1; }); });
  process.stdout.write(`HighStyle API listening on port ${port}\n`);
  return { http, server, stop };
}
if (require.main === module) startServer().catch(async error => { console.error("API startup failed:", error.message); await mongoose.disconnect(); process.exitCode = 1; });
export { startServer };
