import { Controller, Get, Header, Req, UnauthorizedException } from '@nestjs/common';
import { collectDefaultMetrics, Counter, Registry } from 'prom-client';
import type { Request } from 'express';
export const registry = new Registry();
collectDefaultMetrics({ register: registry, prefix: 'maison_' });
export const httpRequests = new Counter({ name: 'maison_http_requests_total', help: 'HTTP requests by route and status', labelNames: ['method','route','status'], registers: [registry] });
@Controller('metrics')
export class MetricsController {
  @Get() @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8') metrics(@Req() req: Request) {
    if (!process.env.METRICS_TOKEN || req.header('x-metrics-token') !== process.env.METRICS_TOKEN) throw new UnauthorizedException();
    return registry.metrics();
  }
}
