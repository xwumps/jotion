import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { MoneyEntriesService } from './money-entries.service';
import { MoneyService } from './money.service';

/** Geld: alles gehört genau einer Person, Fremdes ist immer 404. Gäste sperrt der AuthGuard. */
@Controller()
export class MoneyController {
  constructor(
    private readonly money: MoneyService,
    private readonly entries: MoneyEntriesService,
  ) {}

  @Get('workspaces/:id/money')
  get(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Query('tz') tz?: string) {
    return this.money.get(u, id, tz);
  }

  @Get('workspaces/:id/money/summary')
  summary(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Query('tz') tz?: string) {
    return this.money.summary(u, id, tz);
  }

  @Post('workspaces/:id/money')
  @HttpCode(204)
  setup(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.money.setup(u, id, body);
  }

  @Patch('workspaces/:id/money')
  @HttpCode(204)
  profile(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.money.updateProfile(u, id, body);
  }

  // Buchungen

  @Get('workspaces/:id/money/entries')
  list(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.entries.list(u, id, { from, to });
  }

  @Post('workspaces/:id/money/entries')
  createEntry(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.entries.create(u, id, body);
  }

  @Post('workspaces/:id/money/import')
  @HttpCode(200)
  importRows(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.entries.importRows(u, id, body);
  }

  @Get('workspaces/:id/money/export')
  async export(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Res() res: FastifyReply,
  ) {
    const { name, csv } = await this.entries.export(u, id);
    return res
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="${name}"`)
      .header('cache-control', 'no-store')
      .send(csv);
  }

  @Patch('money/entries/:id')
  @HttpCode(204)
  updateEntry(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.entries.update(u, id, body);
  }

  @Delete('money/entries/:id')
  @HttpCode(204)
  removeEntry(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.entries.remove(u, id);
  }

  // Konten und Kategorien

  @Post('workspaces/:id/money/accounts')
  createAccount(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.money.createAccount(u, id, body);
  }

  @Patch('money/accounts/:id')
  @HttpCode(204)
  updateAccount(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Body() body: unknown,
    @Query('tz') tz?: string,
  ) {
    return this.money.updateAccount(u, id, body, tz);
  }

  @Delete('money/accounts/:id')
  @HttpCode(204)
  removeAccount(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.money.removeAccount(u, id);
  }

  @Post('workspaces/:id/money/categories')
  createCategory(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.money.createCategory(u, id, body);
  }

  @Patch('money/categories/:id')
  @HttpCode(204)
  updateCategory(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.money.updateCategory(u, id, body);
  }

  @Delete('money/categories/:id')
  @HttpCode(204)
  removeCategory(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.money.removeCategory(u, id);
  }

  // Wiederkehrendes

  @Post('workspaces/:id/money/recurring')
  createRecurring(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Body() body: unknown,
    @Query('tz') tz?: string,
  ) {
    return this.money.createRecurring(u, id, body, tz);
  }

  @Patch('money/recurring/:id')
  @HttpCode(204)
  updateRecurring(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Body() body: unknown,
    @Query('tz') tz?: string,
  ) {
    return this.money.updateRecurring(u, id, body, tz);
  }

  @Delete('money/recurring/:id')
  @HttpCode(204)
  removeRecurring(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.money.removeRecurring(u, id);
  }

  // Sparziele

  @Post('workspaces/:id/money/goals')
  createGoal(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.money.createGoal(u, id, body);
  }

  @Patch('money/goals/:id')
  @HttpCode(204)
  updateGoal(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.money.updateGoal(u, id, body);
  }

  @Post('money/goals/:id/deposits')
  @HttpCode(204)
  deposit(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.money.deposit(u, id, body);
  }

  @Delete('money/goals/:id')
  @HttpCode(204)
  removeGoal(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.money.removeGoal(u, id);
  }

  // Offene Beträge

  @Post('workspaces/:id/money/debts')
  createDebt(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.money.createDebt(u, id, body);
  }

  @Patch('money/debts/:id')
  @HttpCode(204)
  updateDebt(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.money.updateDebt(u, id, body);
  }

  @Delete('money/debts/:id')
  @HttpCode(204)
  removeDebt(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.money.removeDebt(u, id);
  }
}
