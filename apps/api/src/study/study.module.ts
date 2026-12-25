import { Module } from '@nestjs/common';
import { DatabasesModule } from '../databases/databases.module';
import { PagesModule } from '../pages/pages.module';
import { StudyController } from './study.controller';
import { StudyService } from './study.service';

@Module({
  imports: [DatabasesModule, PagesModule],
  controllers: [StudyController],
  providers: [StudyService],
})
export class StudyModule {}
