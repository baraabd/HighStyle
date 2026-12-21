import "dotenv/config";
import { Redis } from "ioredis";
import mongoose = require("mongoose");
import connect = require("../Config/DataBase");
import { sandboxSettings } from "./access";
import { prepareCj } from "./initialize";
import { startQueue } from "./queue";
import { CjClient } from "./client";
import { processor } from "./execute";
import { monitorBacklog } from "./slack";
import { scheduleChecks } from "./maintenance";
import { heartbeat } from "./health";

export async function runWorker(role = "all") {
  if (!["all", "fulfillment", "webhooks", "monitor"].includes(role)) throw new Error("Unknown CJ worker");
  const { redisUrl, apiKey, companyId } = sandboxSettings();
  await connect();
  await prepareCj();
  const redis = new Redis(redisUrl, { maxRetriesPerRequest: null, lazyConnect: true });
  redis.on("error", () => console.error("CJ Redis connection unavailable"));
  await redis.connect();
  const client = new CjClient(redis, apiKey);
  const execute = processor(client, redis);
  const closers: Array<() => Promise<void>> = [];
  const roles = (["fulfillment", "webhooks", "monitor"] as const).filter(name => role === "all" || name === role);
  for (const name of roles) {
    if (name !== "monitor") closers.push(startQueue(redis, companyId, execute, name));
  }
  let monitor: Promise<void> | undefined;
  function tick() {
    if (redis.status !== "ready") return;
    void heartbeat(companyId, roles).catch(() => console.warn("CJ heartbeat unavailable"));
    if (!roles.includes("monitor") || monitor) return;
    monitor = Promise.allSettled([scheduleChecks(companyId), monitorBacklog(redis)]).then(results => {
      if (results.some(row => row.status === "rejected")) console.warn("CJ maintenance incomplete");
    }).finally(() => { monitor = undefined; });
  }
  const timer = setInterval(tick, 60_000);
  tick();
  let stopped = false;
  async function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    const deadline = setTimeout(() => process.exit(1), 45_000);
    deadline.unref();
    await Promise.all([...closers.map(close => close()), monitor]);
    redis.disconnect();
    await mongoose.disconnect();
    clearTimeout(deadline);
  }
  const shutdown = () => { void stop().catch(() => { process.exitCode = 1; }); };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  console.info("CJ sandbox worker ready", { roles });
  return stop;
}

if (require.main === module) runWorker(process.argv[2]).catch(() => {
  console.error("CJ worker could not start. Verify sandbox settings, local replica set and Redis.");
  process.exit(1);
});
