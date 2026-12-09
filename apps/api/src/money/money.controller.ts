import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard, Roles, RolesGuard } from '../iam/jwt.strategy';
import type { AuthedRequest } from '../common/request-user';
import { MoneyService } from './money.service';
@Controller('money') @UseGuards(JwtAuthGuard)
export class MoneyController {
  constructor(private readonly money: MoneyService) {}
  @Get('wallet') wallet(@Req() req: AuthedRequest) { return this.money.wallet(req.user.id); }
  @Get('topups/mine') mine(@Req() req: AuthedRequest) { return this.money.topupsMine(req.user.id); }
  @Post('topups') request(@Req() req: AuthedRequest, @Body() body: unknown) { return this.money.requestTopup(req.user.id, body); }
  @Get('topups') @UseGuards(RolesGuard) @Roles(Role.ADMIN) all() { return this.money.topupsAll(); }
  @Post('topups/:id/confirm') @UseGuards(RolesGuard) @Roles(Role.ADMIN) confirm(@Param('id') id: string, @Req() req: AuthedRequest, @Body() body: unknown) { return this.money.confirmTopup(id, req.user.id, body); }
  @Post('topups/:id/reject') @UseGuards(RolesGuard) @Roles(Role.ADMIN) reject(@Param('id') id: string, @Req() req: AuthedRequest) { return this.money.rejectTopup(id, req.user.id); }
  @Post('escrows/:requestId/hold') hold(@Param('requestId') id: string, @Req() req: AuthedRequest) { return this.money.hold(req.user.id, id); }
  @Post('escrows/:requestId/release') @UseGuards(RolesGuard) @Roles(Role.ADMIN) release(@Param('requestId') id: string) { return this.money.release(id); }
  @Get('oversight') @UseGuards(RolesGuard) @Roles(Role.ADMIN) oversight() { return this.money.oversight(); }
}
