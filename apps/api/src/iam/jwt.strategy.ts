import { LegacyIdentityService } from '../common/legacy-identity.service';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, ExtractJwt } from 'passport-jwt';
import { DbService } from '../common/shared.module';
import type { AuthUser } from '../common/request-user';
import type { Request } from 'express';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { SetMetadata, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import type { Role } from '@prisma/client';

interface Payload { sub: string; sid: string; typ: string }
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private readonly db: DbService, private readonly legacy: LegacyIdentityService) {
    super({ passReqToCallback: true, jwtFromRequest: ExtractJwt.fromExtractors([(req: Request) => (req?.cookies as Record<string,string> | undefined)?.access_token || null]), ignoreExpiration: false, algorithms: ['HS256'], secretOrKey: process.env.JWT_ACCESS_SECRET || (() => { throw new Error('Run npm run maison:setup: JWT_ACCESS_SECRET missing'); })() });
  }
  async validate(req: Request, payload: Payload): Promise<AuthUser> {
    if (payload.typ !== 'access') throw new UnauthorizedException();
    const session = await this.db.refreshSession.findUnique({ where: { id: payload.sid }, include: { user: true } });
    if (!session || session.user.disabledAt || session.userId !== payload.sub || session.revokedAt || session.expiresAt < new Date()) throw new UnauthorizedException();
    if (session.user.externalSubject) {
      const current=await this.legacy.verify(req.cookies?.token);
      if(current.subject!==session.user.externalSubject||current.companyId!==session.user.externalCompanyId||current.role!==session.user.role)throw new UnauthorizedException('HighStyle membership changed');
    }
    return { id: session.userId, email: session.user.email, role: session.user.role, sid: session.id };
  }
}
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
export const Roles = (...roles: Role[]) => SetMetadata('roles', roles);
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}
  canActivate(ctx: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<Role[]>('roles', [ctx.getHandler(), ctx.getClass()]);
    if (!roles?.length) return true;
    const user = ctx.switchToHttp().getRequest<{ user?: AuthUser }>().user;
    if (!user || !roles.includes(user.role)) throw new ForbiddenException('Insufficient permissions');
    return true;
  }
}
