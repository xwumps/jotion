import { Module } from '@nestjs/common';
import { DatabasesModule } from '../databases/databases.module';
import { TemplatesModule } from '../templates/templates.module';
import { IntegrationsController, OAuthCallbackController } from './integrations.controller';
import { IntegrationsService } from './integrations.service';
import { SchoolService } from './school.service';
import { SyncRunnerService } from './sync-runner.service';

@Module({
  imports: [DatabasesModule, TemplatesModule],
  controllers: [IntegrationsController, OAuthCallbackController],
  providers: [IntegrationsService, SchoolService, SyncRunnerService],
  exports: [SyncRunnerService],
})
export class IntegrationsModule {}
