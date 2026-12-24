import { Module } from '@nestjs/common';
import { DatabasesModule } from '../databases/databases.module';
import { DateRowsService } from './date-rows.service';
import { PlannerController } from './planner.controller';
import { PlannerService } from './planner.service';
import { QuickCaptureService } from './quick-capture.service';

@Module({
  imports: [DatabasesModule],
  controllers: [PlannerController],
  providers: [DateRowsService, PlannerService, QuickCaptureService],
  exports: [DateRowsService],
})
export class PlannerModule {}
