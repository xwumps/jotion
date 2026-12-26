import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { FamilyService } from './family.service';

/** Familienplaner: gehört allen Mitgliedern des Workspace. Gäste sperrt der AuthGuard. */
@Controller()
export class FamilyController {
  constructor(private readonly family: FamilyService) {}

  @Get('workspaces/:id/family')
  get(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Query() query: unknown) {
    return this.family.get(u, id, query);
  }

  /** part: people, events, chores, rewards oder notes */
  @Post('workspaces/:id/family/:part')
  create(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Param('part') part: string,
    @Body() body: unknown,
  ) {
    return this.family.create(u, id, part, body);
  }

  @Put('family/:part/:id')
  @HttpCode(204)
  update(
    @CurrentUser() u: AuthUser,
    @Param('part') part: string,
    @Param('id', UUID) id: string,
    @Body() body: unknown,
  ) {
    return this.family.update(u, part, id, body);
  }

  @Delete('family/:part/:id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthUser, @Param('part') part: string, @Param('id', UUID) id: string) {
    return this.family.remove(u, part, id);
  }

  @Post('family/events/:id/skip')
  @HttpCode(204)
  skip(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.family.skip(u, id, body);
  }

  @Post('family/chores/:id/check')
  @HttpCode(204)
  check(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.family.check(u, id, body);
  }

  @Post('family/rewards/:id/redeem')
  redeem(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.family.redeem(u, id, body);
  }

  /** Einlösen zurücknehmen */
  @Post('family/redemptions/:id/undo')
  @HttpCode(204)
  undoRedeem(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.family.undoRedeem(u, id);
  }
}
