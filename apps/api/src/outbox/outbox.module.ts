import { Module } from '@nestjs/common';
import { OutboxWorker } from './outbox.worker';
import { RealtimeModule } from '../realtime/realtime.module';
import { NotificationsModule } from '../notifications/notifications.module';
@Module({ imports: [RealtimeModule, NotificationsModule], providers: [OutboxWorker], exports: [OutboxWorker] })
export class OutboxModule {}
