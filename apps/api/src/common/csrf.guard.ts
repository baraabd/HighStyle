import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { csrfEqual } from '@maison/domain';
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    if (ctx.getType() !== 'http') return true;
    const req = ctx.switchToHttp().getRequest<Request>();
    if (['GET','HEAD','OPTIONS'].includes(req.method)) return true;
    const origin=req.get('origin');
    const allowed=[process.env.APP_ORIGIN,process.env.ADMIN_ORIGIN,process.env.GATEWAY_ORIGIN].filter(Boolean);
    if (origin && !allowed.includes(origin)) throw new ForbiddenException('Origin is not allowed');
    if ((Number(req.headers['content-length']||0)>0 || req.headers['transfer-encoding']) && !req.is('application/json')) throw new ForbiddenException('JSON request required');
    if (['/api/v1/iam/otp/request','/api/v1/iam/otp/verify'].includes(req.path)) { if(!req.is('application/json')) throw new ForbiddenException('JSON required'); return true; }
    const cookie=req.cookies?.csrf_token, header=req.get('x-csrf-token');
    if(!csrfEqual(cookie,header))throw new ForbiddenException('CSRF token missing or invalid');
    return true;
  }
}
