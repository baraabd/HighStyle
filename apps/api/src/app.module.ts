import { MerchantModule } from './merchant/merchant.module';
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { SharedModule } from './common/shared.module';
import { CsrfGuard } from './common/csrf.guard';
import { IamModule } from './iam/iam.module';
import { RequestsModule } from './requests/requests.module';
import { MoneyModule } from './money/money.module';
import { DisputesModule } from './disputes/disputes.module';
import { MediaModule } from './media/media.module';
import { ProductsModule } from './products/products.module';
import { OutboxModule } from './outbox/outbox.module';
import { RealtimeModule } from './realtime/realtime.module';
import { NotificationsModule } from './notifications/notifications.module';
import { MetricsModule } from './metrics/metrics.module';
import { HealthModule } from './health/health.module';
@Module({
  imports: [LoggerModule.forRoot({ pinoHttp: { level: process.env.NODE_ENV === 'production' ? 'info' : 'debug', redact: { paths: ['req.headers.cookie','req.headers.authorization','req.body.code', 'res.headers.set-cookie'], censor: '[redacted]' } } }), SharedModule, IamModule, MerchantModule, RequestsModule, MoneyModule, DisputesModule, MediaModule, ProductsModule, OutboxModule, RealtimeModule, NotificationsModule, MetricsModule, HealthModule],
  providers: [{ provide: APP_GUARD, useClass: CsrfGuard }]
})
export class AppModule {}
