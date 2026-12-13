import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { stockImportSchema, stockSearchSchema } from '@jotion/shared';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { parse } from '../common/validation';
import { StockService } from './stock.service';

@Controller()
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Get('stock/images')
  search(@Query() query: unknown) {
    const { q, page } = parse(stockSearchSchema, query);
    return this.stock.search(q, page);
  }

  @Post('workspaces/:id/stock/import')
  import(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.stock.import(u, id, parse(stockImportSchema, body).id);
  }
}
