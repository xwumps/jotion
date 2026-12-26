import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { PagesModule } from '../pages/pages.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { AiProvidersService } from './providers.service';

@Module({
  imports: [AiModule, PagesModule],
  controllers: [AssistantController],
  providers: [AssistantService, AiProvidersService],
})
export class AssistantModule {}
