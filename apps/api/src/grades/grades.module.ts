import { Module } from '@nestjs/common';
import { DatabasesModule } from '../databases/databases.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { GradesController } from './grades.controller';
import { GradesService } from './grades.service';
import { SchoolGradesService } from './school-grades.service';

@Module({
  imports: [DatabasesModule, IntegrationsModule],
  controllers: [GradesController],
  providers: [GradesService, SchoolGradesService],
})
export class GradesModule {}
