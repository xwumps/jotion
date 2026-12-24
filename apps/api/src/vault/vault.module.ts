import { Module } from '@nestjs/common';
import { CollabModule } from '../collab/collab.module';
import { PagesModule } from '../pages/pages.module';
import { GraphService } from './graph.service';
import { LinksService } from './links.service';
import { VaultController } from './vault.controller';

@Module({
  imports: [CollabModule, PagesModule],
  controllers: [VaultController],
  providers: [GraphService, LinksService],
})
export class VaultModule {}
