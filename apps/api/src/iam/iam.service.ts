import { LegacyIdentityService } from '../common/legacy-identity.service';
import { BadRequestException, Injectable, HttpException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes, randomInt, createHmac } from 'node:crypto';
import * as argon2 from 'argon2';
import { DbService, RedisService } from '../common/shared.module';
import { NotificationsService } from '../notifications/notifications.service';
import type { Response } from 'express';

const DAY = 24 * 60 * 60 * 1000;
@Injectable()
export class IamService {
  constructor(private readonly db: DbService, private readonly redis: RedisService, private readonly jwt: JwtService, private readonly notifications: NotificationsService, private readonly legacy: LegacyIdentityService) {}
  private hashOtp(email: string, code: string) { return createHmac('sha256', process.env.OTP_PEPPER || (() => { throw new Error('OTP_PEPPER missing'); })()).update(`${email}:${code}`).digest('hex'); }
  private async limit(key: string, max: number, ttl: number) {
    const n = Number(await this.redis.eval('local n=redis.call("INCR",KEYS[1]); if n==1 then redis.call("EXPIRE",KEYS[1],ARGV[1]); end; return n', 1, key, ttl));
    if (n > max) throw new HttpException('محاولات متكررة. جرّب لاحقًا.', 429);
  }
  async requestOtp(email: string, ip: string) {
    await this.limit(`otp:ip:${ip}`, 12, 900);
    await this.limit(`otp:email:${email}`, 3, 900);
    const code = String(randomInt(0, 1_000_000)).padStart(6,'0');
    await this.redis.set(`otp:code:${email}`, this.hashOtp(email, code), 'EX', 300);
    await this.notifications.sendOtp(email, code);
    return { message: 'إذا كان البريد صالحًا ستصلك رسالة تحقق', expiresInSeconds: 300 };
  }
  async verifyOtp(email: string, code: string, displayName: string | undefined, res: Response) {
    await this.limit(`otp:attempts:${email}`, 5, 300);
    const expected = this.hashOtp(email, code);
    const used = await this.redis.eval('if redis.call("GET", KEYS[1]) == ARGV[1] then redis.call("DEL", KEYS[1]); return 1 else return 0 end', 1, `otp:code:${email}`, expected) as number;
    if (used !== 1) throw new UnauthorizedException('رمز التحقق غير صحيح أو منتهي');
    await this.redis.del(`otp:attempts:${email}`);
    const user = await this.db.user.upsert({ where: { email }, update: {}, create: { email, displayName: displayName || email.split('@')[0] } });
    if (user.disabledAt) throw new UnauthorizedException('Account unavailable');
    await this.db.wallet.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
    await this.issueTokens(user.id, null, res);
    return { id: user.id, email: user.email, displayName: user.displayName, role: user.role };
  }
  private async issueTokens(userId: string, sessionId: string | null, res: Response, expectedHash?: string) {
    const expiresAt = new Date(Date.now() + 30 * DAY);
    const session = sessionId ? await this.db.refreshSession.findUniqueOrThrow({ where: { id: sessionId } }) : await this.db.refreshSession.create({ data: { userId, tokenHash: 'pending', expiresAt } });
    const sid = session.id;
    const access = await this.jwt.signAsync({ sub: userId, sid, typ: 'access' }, { secret: process.env.JWT_ACCESS_SECRET, expiresIn: '15m' });
    const refresh = await this.jwt.signAsync({ sub: userId, sid, typ: 'refresh', jti: randomBytes(16).toString('hex') }, { secret: process.env.JWT_REFRESH_SECRET, expiresIn: '30d' });
    const hash = await argon2.hash(refresh);
    if (sessionId) {
      const rotated = await this.db.refreshSession.updateMany({ where: { id: sid, tokenHash: expectedHash ?? session.tokenHash, revokedAt: null }, data: { tokenHash: hash, lastUsedAt: new Date() } });
      if (rotated.count !== 1) { await this.db.refreshSession.update({ where: { id: sid }, data: { revokedAt: new Date() } }); throw new UnauthorizedException('Session revoked after token reuse'); }
    } else await this.db.refreshSession.update({ where: { id: sid }, data: { tokenHash: hash } });
    this.cookies(res, access, refresh);
  }
  private cookies(res: Response, access: string, refresh: string) {
    const secure = process.env.NODE_ENV === 'production';
    const opts = { httpOnly: true, secure, sameSite: 'lax' as const, path: '/', ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}) };
    res.cookie('access_token', access, { ...opts, maxAge: 15 * 60_000 });
    res.cookie('refresh_token', refresh, { ...opts, maxAge: 30 * DAY });
    res.cookie('csrf_token', randomBytes(32).toString('hex'), { ...opts, httpOnly: false, maxAge: 30 * DAY });
  }
  async rotate(refresh: string | undefined, res: Response, legacyToken?: string) {
    if (!refresh) throw new UnauthorizedException('Missing refresh token');
    let payload: { sub: string; sid: string; typ: string };
    try { payload = await this.jwt.verifyAsync(refresh, { secret: process.env.JWT_REFRESH_SECRET, algorithms: ['HS256'] }); }
    catch { throw new UnauthorizedException('Invalid refresh token'); }
    if (payload.typ !== 'refresh') throw new UnauthorizedException();
    const session = await this.db.refreshSession.findUnique({ where: { id: payload.sid }, include: { user: true } });
    if (!session || session.user.disabledAt || session.userId !== payload.sub || session.revokedAt || session.expiresAt < new Date()) throw new UnauthorizedException();
    if (session.user.externalSubject) { const current = await this.legacy.verify(legacyToken); if (current.subject !== session.user.externalSubject || current.role !== session.user.role || current.companyId !== session.user.externalCompanyId) throw new UnauthorizedException('HighStyle membership changed; reconnect'); }
    const valid = await argon2.verify(session.tokenHash, refresh).catch(() => false);
    if (!valid) {
      await this.db.refreshSession.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
      throw new UnauthorizedException('Refresh token replay detected');
    }
    await this.issueTokens(payload.sub, payload.sid, res, session.tokenHash);
    return { ok: true };
  }
  async linkLegacy(token: unknown, res: Response) {
    const identity=await this.legacy.verify(token);
    const occupied=await this.db.user.findUnique({where:{email:identity.email}});
    if(occupied && occupied.externalSubject!==identity.subject) throw new BadRequestException('Email already belongs to a separate local account; explicit owner-reviewed linking required');
    const user=await this.db.user.upsert({where:{externalSubject:identity.subject},create:{externalSubject:identity.subject,externalCompanyId:identity.companyId,email:identity.email,displayName:identity.displayName,role:identity.role},update:{externalCompanyId:identity.companyId,displayName:identity.displayName,role:identity.role}});
    if(user.disabledAt)throw new UnauthorizedException();
    await this.db.wallet.upsert({where:{userId:user.id},create:{userId:user.id},update:{}});
    await this.issueTokens(user.id,null,res);
    return {id:user.id,displayName:user.displayName,role:user.role,email:user.email};
  }
  async logout(sid: string, res: Response) {
    await this.db.refreshSession.updateMany({ where: { id: sid }, data: { revokedAt: new Date() } });
    const opts = { path: '/', ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}) };
    res.clearCookie('access_token', opts); res.clearCookie('refresh_token', opts); res.clearCookie('csrf_token', opts);
    return { ok: true };
  }
}
