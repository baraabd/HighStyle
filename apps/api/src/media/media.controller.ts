import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../iam/jwt.strategy';
import type { AuthedRequest } from '../common/request-user';
import { MediaService } from './media.service';
@Controller('media') @UseGuards(JwtAuthGuard)
export class MediaController {
  constructor(private readonly media: MediaService) {}
  @Post('presign') presign(@Req() req: AuthedRequest, @Body() body: unknown) { return this.media.presign(req.user.id, body); }
  @Get('read') read(@Req() req: AuthedRequest, @Query('key') key: string) { return this.media.readUrl(req.user.id, key); }
}
