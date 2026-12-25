import { Module } from '@nestjs/common';
import { CollabModule } from '../collab/collab.module';
import { DatabasesModule } from '../databases/databases.module';
import { PagesModule } from '../pages/pages.module';
import { GraphService } from './graph.service';
import { JournalService } from './journal.service';
import { LinksService } from './links.service';
import { TagsService } from './tags.service';
import { VaultController } from './vault.controller';

@Module({
  imports: [CollabModule, DatabasesModule, PagesModule],
  controllers: [VaultController],
  providers: [GraphService, JournalService, LinksService, TagsService],
})
export class VaultModule {}
