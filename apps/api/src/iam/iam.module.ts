import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { IamService } from './iam.service';
import { IamController } from './iam.controller';
import { JwtStrategy, JwtAuthGuard, RolesGuard } from './jwt.strategy';
import { NotificationsModule } from '../notifications/notifications.module';
@Module({ imports: [JwtModule.register({}), PassportModule, NotificationsModule], providers: [IamService, JwtStrategy, JwtAuthGuard, RolesGuard], controllers: [IamController], exports: [JwtAuthGuard, RolesGuard, JwtModule] })
export class IamModule {}
