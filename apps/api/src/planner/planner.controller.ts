import { Controller, Get, Param, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { PlannerService } from './planner.service';

/** Planen: "Mein Tag" */
@Controller()
export class PlannerController {
  constructor(private readonly planner: PlannerService) {}

  @Get('workspaces/:ws/planner')
  get(@CurrentUser() u: AuthUser, @Param('ws', UUID) ws: string, @Query() query: unknown) {
    return this.planner.get(u, ws, query);
  }
}
