import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { PagesModule } from '../pages/pages.module';
import { PlannerModule } from '../planner/planner.module';
import { InsightsController } from './insights.controller';
import { InsightsService } from './insights.service';

@Module({
  imports: [AiModule, PagesModule, PlannerModule],
  controllers: [InsightsController],
  providers: [InsightsService],
})
export class InsightsModule {}
