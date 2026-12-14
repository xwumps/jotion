import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CollabService } from './collab.service';
import { DocStore } from './doc-store';
import { TasksController } from './tasks.controller';

@Global()
@Module({
  imports: [AuthModule],
  controllers: [TasksController],
  providers: [CollabService, DocStore],
  exports: [CollabService, DocStore],
})
export class CollabModule {}
