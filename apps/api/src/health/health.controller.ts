import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DbService, RedisService } from '../common/shared.module';
@Controller('health')
export class HealthController {
  constructor(private readonly db: DbService, private readonly redis: RedisService) {}
  @Get('live') live() { return { status: 'ok', uptimeSeconds: Math.floor(process.uptime()) }; }
  @Get('ready') async ready() {
    try { await Promise.all([this.db.$queryRaw`SELECT 1`, this.redis.ping()]); return { status: 'ready', checks: ['postgres', 'redis'] }; }
    catch { throw new ServiceUnavailableException({ status: 'not_ready' }); }
  }
}
