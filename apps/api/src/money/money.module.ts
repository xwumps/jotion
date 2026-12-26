import { Module } from '@nestjs/common';
import { MoneyController } from './money.controller';
import { MoneyEntriesService } from './money-entries.service';
import { MoneyService } from './money.service';

@Module({
  controllers: [MoneyController],
  providers: [MoneyService, MoneyEntriesService],
})
export class MoneyModule {}
