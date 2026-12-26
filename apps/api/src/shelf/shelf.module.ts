import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { ShelfController } from './shelf.controller';
import { ShelfService } from './shelf.service';

@Module({ imports: [FilesModule], controllers: [ShelfController], providers: [ShelfService] })
export class ShelfModule {}
