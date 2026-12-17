import "reflect-metadata";
import { Module } from "@nestjs/common";
import { bindResolver, GulfResolver } from "./resolver";
import { NestFactory, ExternalContextCreator } from "@nestjs/core";
import { BrandsGatewayClient, CatalogSyncService, FeedService } from "./catalog";
import { OrderDispatchService, TrackingService } from "./shipping";
import { ReturnsService, PaymentService } from "./returns";
import { ShippingService, PricingService, check } from "./pricing";
import { GulfCheckoutService } from "./checkout";
import { TapProvider } from "./tap";
import { OperationsService } from "./operations";

@Module({ providers: [
  CatalogSyncService, FeedService, BrandsGatewayClient, PricingService, ShippingService, PaymentService,
  OrderDispatchService, TrackingService, ReturnsService, GulfCheckoutService, TapProvider, OperationsService, GulfResolver,
] })
export class GulfModule {}

async function create() {
  const ctx = await NestFactory.createApplicationContext(GulfModule, { logger: false, abortOnError: false });
  return {
    ctx, resolve: bindResolver(ctx.get(GulfResolver), ctx.get(ExternalContextCreator)),
    sync: ctx.get(CatalogSyncService), dispatch: ctx.get(OrderDispatchService),
    tracking: ctx.get(TrackingService), returns: ctx.get(ReturnsService), checkout: ctx.get(GulfCheckoutService),
    operations: ctx.get(OperationsService), tap: ctx.get(TapProvider),
  };
}
let instance: ReturnType<typeof create> | undefined;
export function services() {
  check(process.env.GULF_ENABLED === "true", "Gulf commerce is disabled", 503);
  instance ??= create().catch(error => { instance = undefined; throw error; });
  return instance;
}

function periodic(name: string, ms: number, work: () => Promise<unknown>) {
  let active: Promise<void> | undefined;
  const run = () => {
    if (active) return;
    active = work().then(() => undefined).catch(() => {
      process.stderr.write(JSON.stringify({ component: "gulf", operation: name, status: "failed" }) + "\n");
    }).finally(() => { active = undefined; });
  };
  const timer = setInterval(run, ms);
  timer.unref();
  run();
  return async () => { clearInterval(timer); await active; };
}

export async function startWorkers() {
  const minutes = Number(process.env.GULF_SYNC_MINUTES ?? "20");
  check(Number.isInteger(minutes) && minutes >= 15 && minutes <= 30, "Invalid supplier sync interval", 503);
  const api = await services();
  const stop: Array<() => Promise<void>> = [];
  if (process.env.GULF_AUTO_SYNC === "true") stop.push(periodic("sync", minutes * 60_000, () => api.sync.sync()));
  if (process.env.GULF_DISPATCH_ENABLED === "true") stop.push(periodic("dispatch", 30_000, () => api.dispatch.dispatchPending()));
  if (process.env.GULF_TRACKING_ENABLED === "true") stop.push(periodic("tracking", 60_000, () => api.tracking.poll()));
  return async () => {
    await Promise.all(stop.map(close => close()));
    await api.ctx.close();
    instance = undefined;
  };
}
