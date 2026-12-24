import { Module } from '@nestjs/common';
import { PlannerModule } from '../planner/planner.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [PlannerModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
