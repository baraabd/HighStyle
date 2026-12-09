import { randomBytes } from 'node:crypto';
import { Body, Controller, Get, Ip, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { IamService } from './iam.service';
import { DbService } from '../common/shared.module';
import { JwtAuthGuard, Roles, RolesGuard } from './jwt.strategy';
import type { AuthedRequest } from '../common/request-user';
import type { Response, Request } from 'express';
import { Role } from '@prisma/client';
import { ProfilePreferencesSchema } from '@maison/contracts';
import { parse } from '../common/validation';

class OtpRequestDto { @IsEmail() @MaxLength(255) email!: string; }
class OtpVerifyDto extends OtpRequestDto { @Matches(/^\d{6}$/) code!: string; @IsOptional() @IsString() @MinLength(2) @MaxLength(80) displayName?: string; }
@Controller('iam')
export class IamController {
  constructor(private readonly auth: IamService, private readonly db: DbService) {}
  @Post('otp/request') requestOtp(@Body() body: OtpRequestDto, @Ip() ip: string) { return this.auth.requestOtp(body.email.trim().toLowerCase(), ip); }
  @Post('otp/verify') verifyOtp(@Body() body: OtpVerifyDto, @Res({ passthrough: true }) res: Response) { return this.auth.verifyOtp(body.email.trim().toLowerCase(), body.code, body.displayName, res); }
  @Get('csrf') csrf(@Res({passthrough:true}) res:Response) { res.cookie('csrf_token',randomBytes(32).toString('hex'),{httpOnly:false,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/'});res.setHeader('Cache-Control','no-store');return {ok:true}; }
  @Post('highstyle') highstyle(@Req() req:Request,@Res({passthrough:true})res:Response) { return this.auth.linkLegacy(req.cookies?.token,res); }
  @Post('refresh') rotate(@Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.auth.rotate((req.cookies as Record<string,string>)?.refresh_token, res, req.cookies?.token); }
  @Post('logout') @UseGuards(JwtAuthGuard) logout(@Req() req: AuthedRequest, @Res({passthrough: true}) res: Response) { return this.auth.logout(req.user.sid, res); }
  @Get('me') @UseGuards(JwtAuthGuard)
  me(@Req() req: AuthedRequest) { return this.db.user.findUnique({ where: { id: req.user.id }, select: { id: true, email: true, displayName: true, role: true, phone: true, whatsappOptIn: true, createdAt: true } }); }
  @Patch('preferences') @UseGuards(JwtAuthGuard)
  preferences(@Req() req: AuthedRequest, @Body() body: unknown) {
    const data = parse(ProfilePreferencesSchema, body);
    return this.db.user.update({ where: { id: req.user.id }, data: { displayName: data.displayName, phone: data.phone || null, whatsappOptIn: data.whatsappOptIn }, select: { id: true, displayName: true, phone: true, whatsappOptIn: true } });
  }
  @Get('providers') @UseGuards(JwtAuthGuard, RolesGuard) @Roles(Role.ADMIN)
  providers() { return this.db.user.findMany({ where: { role: Role.PROVIDER, disabledAt: null }, select: { id: true, displayName: true, email: true } }); }
}
