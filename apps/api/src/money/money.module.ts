import { Module } from '@nestjs/common';
import { IamModule } from '../iam/iam.module';
import { MoneyController } from './money.controller';
import { MoneyService } from './money.service';
@Module({ imports: [IamModule], controllers: [MoneyController], providers: [MoneyService], exports: [MoneyService] })
export class MoneyModule {}
