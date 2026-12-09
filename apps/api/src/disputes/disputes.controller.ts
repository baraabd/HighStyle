import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard, Roles, RolesGuard } from '../iam/jwt.strategy';
import type { AuthedRequest } from '../common/request-user';
import { DisputesService } from './disputes.service';
@Controller('disputes') @UseGuards(JwtAuthGuard)
export class DisputesController {
  constructor(private readonly disputes: DisputesService) {}
  @Get('mine') mine(@Req() req: AuthedRequest) { return this.disputes.mine(req.user.id); }
  @Get() @UseGuards(RolesGuard) @Roles(Role.ADMIN) all() { return this.disputes.all(); }
  @Post('request/:requestId') open(@Param('requestId') id: string, @Req() req: AuthedRequest, @Body() body: unknown) { return this.disputes.open(id, req.user.id, body); }
  @Post(':id/resolve') @UseGuards(RolesGuard) @Roles(Role.ADMIN) resolve(@Param('id') id: string, @Req() req: AuthedRequest, @Body() body: unknown) { return this.disputes.resolve(id, req.user.id, body); }
}
