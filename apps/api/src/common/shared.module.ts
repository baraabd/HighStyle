import { LegacyIdentityService } from './legacy-identity.service';
import { Global, Injectable, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

@Injectable()
export class DbService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() { super({ log: ['error', 'warn'] }); }
  async onModuleInit() { await this.$connect(); }
  async onModuleDestroy() { await this.$disconnect(); }
}

@Injectable()
export class RedisService extends Redis implements OnModuleDestroy {
  constructor() { super(process.env.REDIS_URL || 'redis://localhost:6379', { maxRetriesPerRequest: 1 }); }
  async onModuleDestroy() { this.disconnect(); }
}

@Global()
@Module({ providers: [DbService, RedisService, LegacyIdentityService], exports: [DbService, RedisService, LegacyIdentityService] })
export class SharedModule {}
