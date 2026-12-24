import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { PlannerService } from './planner.service';
import { QuickCaptureService } from './quick-capture.service';

/** Planen: "Mein Tag" und Schnellerfassung */
@Controller()
export class PlannerController {
  constructor(
    private readonly planner: PlannerService,
    private readonly capture: QuickCaptureService,
  ) {}

  @Get('workspaces/:ws/planner')
  get(@CurrentUser() u: AuthUser, @Param('ws', UUID) ws: string, @Query() query: unknown) {
    return this.planner.get(u, ws, query);
  }

  @Get('workspaces/:ws/quick-capture')
  captureSettings(@CurrentUser() u: AuthUser, @Param('ws', UUID) ws: string) {
    return this.capture.get(u, ws);
  }

  @Put('workspaces/:ws/quick-capture')
  setCaptureTarget(
    @CurrentUser() u: AuthUser,
    @Param('ws', UUID) ws: string,
    @Body() body: unknown,
  ) {
    return this.capture.setTarget(u, ws, body);
  }

  @Post('workspaces/:ws/quick-tasks')
  quickTasks(@CurrentUser() u: AuthUser, @Param('ws', UUID) ws: string, @Body() body: unknown) {
    return this.capture.capture(u, ws, body);
  }
}
