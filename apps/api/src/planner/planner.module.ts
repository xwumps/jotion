import { Module } from '@nestjs/common';
import { DatabasesModule } from '../databases/databases.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { CalendarFeedsService } from './calendar-feeds.service';
import { DateRowsService } from './date-rows.service';
import { CalendarService } from './calendar.service';
import { CalendarController, PlannerController } from './planner.controller';
import { PlannerService } from './planner.service';
import { QuickCaptureService } from './quick-capture.service';
import { TasksService } from './tasks.service';

@Module({
  imports: [DatabasesModule, IntegrationsModule],
  controllers: [PlannerController, CalendarController],
  providers: [
    DateRowsService,
    PlannerService,
    CalendarService,
    TasksService,
    QuickCaptureService,
    CalendarFeedsService,
  ],
  exports: [DateRowsService],
})
export class PlannerModule {}
