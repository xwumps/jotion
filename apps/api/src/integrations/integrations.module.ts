import { Module } from '@nestjs/common';
import { DatabasesModule } from '../databases/databases.module';
import { TemplatesModule } from '../templates/templates.module';
import { IntegrationsController, OAuthCallbackController } from './integrations.controller';
import { IntegrationsService } from './integrations.service';
import { SchoolAreaService } from './school-area.service';
import { SchoolController } from './school.controller';
import { SchoolService } from './school.service';
import { SyncRunnerService } from './sync-runner.service';
import { TimetableService } from './timetable.service';

@Module({
  imports: [DatabasesModule, TemplatesModule],
  controllers: [IntegrationsController, OAuthCallbackController, SchoolController],
  providers: [
    IntegrationsService,
    SchoolService,
    SchoolAreaService,
    TimetableService,
    SyncRunnerService,
  ],
  exports: [SyncRunnerService, TimetableService, SchoolAreaService],
})
export class IntegrationsModule {}
