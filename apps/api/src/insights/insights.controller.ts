import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { InsightsService } from './insights.service';

/** Rückblick und Fokus-Minuten: immer nur die eigenen Daten, über alle eigenen Workspaces */
@Controller()
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  @Get('insights')
  get(@CurrentUser() u: AuthUser, @Query() query: unknown) {
    return this.insights.get(u, query);
  }

  @Patch('insights')
  @HttpCode(204)
  settings(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.insights.settings(u, body);
  }

  @Get('insights/review')
  review(@CurrentUser() u: AuthUser, @Query() query: unknown) {
    return this.insights.review(u, query);
  }

  /** Rückblick als private Seite */
  @Post('workspaces/:id/insights/review')
  @HttpCode(200)
  reviewPage(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.insights.reviewPage(u, id, body);
  }

  @Get('focus-sessions')
  focus(@CurrentUser() u: AuthUser) {
    return this.insights.focusDays(u);
  }

  @Post('focus-sessions')
  @HttpCode(200)
  addFocus(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.insights.addFocus(u, body);
  }
}
