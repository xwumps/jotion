import { Module } from '@nestjs/common';
import { CollabModule } from '../collab/collab.module';
import { PagesModule } from '../pages/pages.module';
import { LinksService } from './links.service';
import { VaultController } from './vault.controller';

@Module({
  imports: [CollabModule, PagesModule],
  controllers: [VaultController],
  providers: [LinksService],
})
export class VaultModule {}
