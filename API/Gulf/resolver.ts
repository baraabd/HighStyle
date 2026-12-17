import {
  Catch, Injectable, UseFilters, UseGuards, UseInterceptors,
  type CallHandler, type CanActivate, type ExceptionFilter, type ExecutionContext, type NestInterceptor,
} from "@nestjs/common";
import { ExternalContextCreator } from "@nestjs/core";
import { channel } from "node:diagnostics_channel";
import { finalize, tap } from "rxjs";
import { GulfCheckoutService } from "./checkout";
import { CatalogSyncService } from "./catalog";
import { OperationsService } from "./operations";
import { ReturnsService } from "./returns";
import { OrderDispatchService, TrackingService } from "./shipping";
import type { Checkout } from "./address";

type Identity = Parameters<GulfCheckoutService["start"]>[1];
type Page = { page?: number; limit?: number };
type ByOrder = { orderId: string };
type ReturnDoc = Awaited<ReturnType<ReturnsService["request"]>>;
const CustomError = require("../Utilities/CustomError") as new (message: string, status: number) => Error;
const access: { pagination(page: number, limit: number): { skip: number; limit: number } } = require("../Security/access");
const http: { createAttemptLimiter(options: { limit: number; windowMs: number }): (id: string) => void } = require("../Security/http");
const metrics = channel("highstyle.gulf.graphql");

class GulfRateGuard implements CanActivate {
  private readonly limits = new Map([
    ["startGulfCheckout", http.createAttemptLimiter({ limit: 10, windowMs: 60_000 })],
    ["syncGulfCatalog", http.createAttemptLimiter({ limit: 3, windowMs: 60_000 })],
  ]);

  canActivate(context: ExecutionContext) {
    const limit = this.limits.get(context.getHandler().name);
    if (limit) {
      const identity = context.getArgByIndex<Identity>(1);
      if (!identity?.userId) throw new CustomError("Sign in to continue", 401);
      try { limit(identity.userId); }
      catch { throw new CustomError("Too many requests, try again shortly", 429); }
    }
    return true;
  }
}

class GulfMetrics implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler<unknown>) {
    const started = performance.now();
    const operation = context.getHandler().name;
    let failed = false;
    return next.handle().pipe(
      tap({ error: () => { failed = true; } }),
      finalize(() => metrics.publish({ operation, failed, durationMs: performance.now() - started })),
    );
  }
}

@Catch()
class GulfExceptionFilter implements ExceptionFilter {
  catch(error: unknown): never {
    if (error instanceof CustomError) throw error;
    if (error instanceof Error && error.message === "BG_SYNC_BUSY") throw new CustomError("Catalog sync is already running", 409);
    throw new CustomError("Gulf operation unavailable. Check the current status before retrying.", 503);
  }
}

function customerReturn(doc: ReturnDoc) {
  const values = "toObject" in doc && typeof doc.toObject === "function" ? doc.toObject() as ReturnDoc : doc;
  const { evidence: _evidence, refundId: _refund, ...visible } = values;
  return visible;
}

@Injectable()
@UseGuards(new GulfRateGuard())
@UseInterceptors(new GulfMetrics())
@UseFilters(new GulfExceptionFilter())
export class GulfResolver {
  constructor(private readonly checkout: GulfCheckoutService, private readonly sync: CatalogSyncService,
    private readonly operations: OperationsService, private readonly returns: ReturnsService,
    private readonly dispatch: OrderDispatchService, private readonly tracking: TrackingService) {}

  gulfCatalog(args: Page & { country: string }) {
    const { skip, limit } = access.pagination(args.page ?? 1, args.limit ?? 20);
    return this.checkout.catalog(args.country, skip, limit);
  }

  gulfQuotes(args: Pick<Checkout, "productId" | "country" | "quantity">) {
    return this.checkout.quotes(args);
  }

  gulfJourney({ orderId }: ByOrder, identity: Identity) {
    return this.operations.journey(identity.userId, orderId);
  }

  gulfOperations(args: Page) {
    const { skip, limit } = access.pagination(args.page ?? 1, args.limit ?? 20);
    return this.operations.list(skip, limit);
  }

  gulfSyncRuns() { return this.operations.runs(); }

  startGulfCheckout({ input }: { input: Checkout }, identity: Identity) {
    return this.checkout.start(input, identity);
  }

  async requestGulfReturn({ input }: { input: Parameters<ReturnsService["request"]>[1] }, identity: Identity) {
    return customerReturn(await this.returns.request(identity.userId, input));
  }

  async shipGulfReturn({ input }: { input: Parameters<ReturnsService["ship"]>[1] }, identity: Identity) {
    return customerReturn(await this.returns.ship(identity.userId, input));
  }

  reviewGulfReturn({ input }: { input: Parameters<ReturnsService["review"]>[0] }) {
    return this.returns.review(input);
  }

  syncGulfCatalog() { return this.sync.sync(); }
  retryGulfDispatch({ orderId }: ByOrder) { return this.dispatch.retry(orderId); }
  reconcileGulfDispatch({ orderId, externalOrderId }: ByOrder & { externalOrderId: number }) {
    return this.dispatch.reconcile(orderId, externalOrderId);
  }
  pollGulfTracking({ orderId }: ByOrder) { return this.tracking.pollOrder(orderId); }
  uploadGulfLabel(args: ByOrder & { trackingNumber: string; carrier: string; pdfBase64: string }) {
    return this.dispatch.uploadLabel(args.orderId, args.trackingNumber, args.carrier, args.pdfBase64);
  }
}

// Execute the Nest handler chain from the existing schema-first Apollo server.
export function bindResolver(resolver: GulfResolver, external: ExternalContextCreator) {
  type Method = keyof GulfResolver;
  type Handler = (...args: unknown[]) => unknown;
  const handlers = new Map<Method, Handler>();
  return (name: Method, args: unknown, identity: unknown) => {
    let handler = handlers.get(name);
    if (!handler) {
      handler = external.create(resolver, resolver[name] as Handler, name, undefined, undefined,
        undefined, undefined, { guards: true, interceptors: true, filters: true }, "graphql");
      handlers.set(name, handler);
    }
    return handler(args, identity);
  };
}
