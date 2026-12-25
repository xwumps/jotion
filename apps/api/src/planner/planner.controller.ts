import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { clientIp, CurrentUser, Public, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { CalendarFeedsService, FEED_REFRESH_MINUTES } from './calendar-feeds.service';
import { CalendarService } from './calendar.service';
import { PlannerService } from './planner.service';
import { QuickCaptureService } from './quick-capture.service';
import { TasksService } from './tasks.service';

/** Planen: "Mein Tag", Kalender, Aufgaben, Schnellerfassung und Verwaltung der Kalender-Abos */
@Controller()
export class PlannerController {
  constructor(
    private readonly planner: PlannerService,
    private readonly calendar: CalendarService,
    private readonly tasks: TasksService,
    private readonly capture: QuickCaptureService,
    private readonly feeds: CalendarFeedsService,
  ) {}

  @Get('workspaces/:ws/planner')
  get(@CurrentUser() u: AuthUser, @Param('ws', UUID) ws: string, @Query() query: unknown) {
    return this.planner.get(u, ws, query);
  }

  @Get('workspaces/:ws/calendar')
  getCalendar(@CurrentUser() u: AuthUser, @Param('ws', UUID) ws: string, @Query() query: unknown) {
    return this.calendar.get(u, ws, query);
  }

  @Get('workspaces/:ws/tasks')
  listTasks(@CurrentUser() u: AuthUser, @Param('ws', UUID) ws: string, @Query() query: unknown) {
    return this.tasks.list(u, ws, query);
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

  @Get('workspaces/:ws/calendar-feeds')
  listFeeds(@CurrentUser() u: AuthUser, @Param('ws', UUID) ws: string) {
    return this.feeds.list(u, ws);
  }

  @Post('workspaces/:ws/calendar-feeds')
  createFeed(@CurrentUser() u: AuthUser, @Param('ws', UUID) ws: string, @Body() body: unknown) {
    return this.feeds.create(u, ws, body);
  }

  @Delete('calendar-feeds/:id')
  @HttpCode(204)
  removeFeed(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string): Promise<void> {
    return this.feeds.remove(u, id);
  }
}

/** Öffentlich: Kalender-Abo für Kalender-Apps; die geheime Adresse ist der Zugang */
@Controller('calendar')
export class CalendarController {
  constructor(private readonly feeds: CalendarFeedsService) {}

  @Public()
  @Get(':file')
  async read(
    @Param('file') file: string,
    @Headers('if-none-match') known: string | undefined,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<string | undefined> {
    const { body, etag } = await this.feeds.read(file.replace(/\.ics$/, ''), clientIp(req));
    void reply.headers({
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'inline; filename="jotion.ics"',
      'cache-control': `private, max-age=${FEED_REFRESH_MINUTES * 60}`,
      'x-robots-tag': 'noindex',
      etag,
    });
    // Proxys machen aus dem ETag beim Komprimieren oft einen schwachen (W/)
    if (known?.split(',').some((e) => e.trim().replace(/^W\//, '') === etag)) {
      void reply.status(304);
      return undefined;
    }
    return body;
  }
}
