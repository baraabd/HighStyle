import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { IntakeSchema } from '@maison/contracts';
import { JwtAuthGuard, Roles, RolesGuard } from '../iam/jwt.strategy';
import type { AuthedRequest } from '../common/request-user';
import { RequestsService } from './requests.service';
import { AiIntakeService } from './ai-intake.service';
import { parse } from '../common/validation';
import { z } from 'zod';
import { MediaService } from '../media/media.service';
const IntakeWithMediaSchema=IntakeSchema.extend({imageKey:z.string().max(512).optional()});
@Controller('requests') @UseGuards(JwtAuthGuard)
export class RequestsController {
  constructor(private readonly service: RequestsService, private readonly ai: AiIntakeService, private readonly media:MediaService) {}
  @Post('intake') async intake(@Req() req: AuthedRequest, @Body() body: unknown) {
    const {imageKey,...input}=parse(IntakeWithMediaSchema,body);
    const bytes=imageKey?await this.media.verifiedBytes(req.user.id,imageKey):undefined;
    return this.ai.structure(input,req.user.id,bytes);
  }
  @Post() create(@Req() req: AuthedRequest, @Body() body: unknown) { return this.service.create(req.user, body); }
  @Get('mine') mine(@Req() req: AuthedRequest) { return this.service.mine(req.user.id); }
  @Get() @UseGuards(RolesGuard) @Roles(Role.ADMIN) all() { return this.service.all(); }
  @Get('provider/opportunities') @UseGuards(RolesGuard) @Roles(Role.PROVIDER) opportunities(@Req() req:AuthedRequest){return this.service.opportunities(req.user.id);}
  @Get('provider/assigned') @UseGuards(RolesGuard) @Roles(Role.PROVIDER) assigned(@Req() req:AuthedRequest){return this.service.assigned(req.user.id);}
  @Get(':id/reference') reference(@Param('id') id:string,@Req() req:AuthedRequest){return this.service.reference(id,req.user);}
  @Get(':id') one(@Param('id') id: string, @Req() req: AuthedRequest) { return this.service.one(id, req.user); }
  @Post(':id/quotes') @UseGuards(RolesGuard) @Roles(Role.PROVIDER, Role.ADMIN) createQuote(@Param('id') id: string, @Req() req: AuthedRequest, @Body() body: unknown) { return this.service.createQuote(id, req.user, body); }
  @Post(':id/quotes/:quoteId/accept') accept(@Param('id') id: string, @Param('quoteId') quoteId: string, @Req() req: AuthedRequest) { return this.service.acceptQuote(id, quoteId, req.user.id); }
  @Post(':id/inspection') @UseGuards(RolesGuard) @Roles(Role.ADMIN) inspection(@Param('id') id: string, @Req() req: AuthedRequest, @Body() body: unknown) { return this.service.recordInspection(id, req.user.id, body); }
  @Patch(':id/status') @UseGuards(RolesGuard) @Roles(Role.ADMIN) update(@Param('id') id: string, @Body() body: unknown) { return this.service.updateStatus(id, body); }
}
@Controller('profile/measurements') @UseGuards(JwtAuthGuard)
export class MeasurementsController {
  constructor(private readonly service: RequestsService) {}
  @Get() get(@Req() req: AuthedRequest) { return this.service.getMeasurements(req.user.id); }
  @Post() save(@Req() req: AuthedRequest, @Body() body: unknown) { return this.service.saveMeasurements(req.user.id, body); }
  @Delete() remove(@Req() req: AuthedRequest) { return this.service.deleteMeasurements(req.user.id); }
}
