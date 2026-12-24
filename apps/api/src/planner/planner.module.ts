import { Module } from '@nestjs/common';
import { DateRowsService } from './date-rows.service';
import { PlannerController } from './planner.controller';
import { PlannerService } from './planner.service';

@Module({
  controllers: [PlannerController],
  providers: [DateRowsService, PlannerService],
  exports: [DateRowsService],
})
export class PlannerModule {}
