import { Module } from '@nestjs/common';
import { MediaController } from './media.controller';
import { MediaService } from './media.service';
import { IamModule } from '../iam/iam.module';
@Module({ imports: [IamModule], controllers: [MediaController], providers: [MediaService], exports: [MediaService] })
export class MediaModule {}
