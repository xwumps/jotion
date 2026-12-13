import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { StockController } from './stock.controller';
import { StockService } from './stock.service';

@Module({ imports: [FilesModule], controllers: [StockController], providers: [StockService] })
export class StockModule {}
