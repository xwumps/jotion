import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { HabitsService } from './habits.service';

@Controller()
export class HabitsController {
  constructor(private readonly habits: HabitsService) {}

  @Get('workspaces/:id/habits')
  list(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Query('tz') tz?: string) {
    return this.habits.list(u, id, tz);
  }

  @Post('workspaces/:id/habits')
  create(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.habits.create(u, id, body);
  }

  @Put('workspaces/:id/habits/order')
  @HttpCode(204)
  order(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.habits.order(u, id, body);
  }

  @Patch('habits/:id')
  @HttpCode(204)
  update(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.habits.update(u, id, body);
  }

  @Delete('habits/:id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.habits.remove(u, id);
  }

  @Put('habits/:id/checks/:day')
  @HttpCode(204)
  check(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Param('day') day: string,
    @Body() body: unknown,
  ) {
    return this.habits.check(u, id, day, body);
  }
}
