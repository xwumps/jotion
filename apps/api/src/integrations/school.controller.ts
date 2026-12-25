import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { SchoolAreaService } from './school-area.service';
import { TimetableService } from './timetable.service';

/** Bereich Schule: Stundenplan, Karten, Kontext einer Zeilenseite, Hausaufgabe und Klausur aus einer Stunde, Noten */
@Controller()
export class SchoolController {
  constructor(
    private readonly school: SchoolAreaService,
    private readonly timetables: TimetableService,
  ) {}

  @Get('workspaces/:ws/school-areas')
  areas(@CurrentUser() u: AuthUser, @Param('ws', UUID) ws: string) {
    return this.timetables.list(u, ws);
  }

  @Get('school-areas/:id/timetable')
  timetable(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Query() query: unknown) {
    return this.timetables.timetable(u, id, query);
  }

  @Get('school-areas/:id/agenda')
  agenda(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Query('tz') tz?: string) {
    return this.timetables.agenda(u, id, tz);
  }

  @Get('pages/:id/school')
  context(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.school.context(u, id);
  }

  @Get('workspaces/:ws/integrations/:cid/school')
  forConnection(
    @CurrentUser() u: AuthUser,
    @Param('ws', UUID) ws: string,
    @Param('cid', UUID) cid: string,
  ) {
    return this.school.forConnection(u, ws, cid);
  }

  @Patch('school-areas/:id')
  update(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.school.update(u, id, body);
  }

  @Post('school-areas/:id/homework')
  homework(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.school.homework(u, id, body);
  }

  @Post('school-areas/:id/exams')
  exam(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.school.exam(u, id, body);
  }

  @Get('school-areas/:id/grades')
  grades(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.school.grades(u, id);
  }
}
