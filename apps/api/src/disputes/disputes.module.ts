import { Module } from '@nestjs/common';
import { IamModule } from '../iam/iam.module';
import { DisputesController } from './disputes.controller';
import { DisputesService } from './disputes.service';
@Module({ imports: [IamModule], controllers: [DisputesController], providers: [DisputesService] })
export class DisputesModule {}
