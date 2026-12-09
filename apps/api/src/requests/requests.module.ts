import { Module } from '@nestjs/common';
import { RequestsController, MeasurementsController } from './requests.controller';
import { RequestsService } from './requests.service';
import { AiIntakeService } from './ai-intake.service';
import { IamModule } from '../iam/iam.module';
import { MediaModule } from '../media/media.module';
@Module({ imports: [IamModule, MediaModule], controllers: [RequestsController, MeasurementsController], providers: [RequestsService, AiIntakeService], exports: [AiIntakeService] })
export class RequestsModule {}
