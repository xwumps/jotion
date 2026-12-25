import { Module } from '@nestjs/common';
import { PagesModule } from '../pages/pages.module';
import { BoardsController } from './boards.controller';
import { BoardsService } from './boards.service';

@Module({ imports: [PagesModule], controllers: [BoardsController], providers: [BoardsService] })
export class BoardsModule {}
