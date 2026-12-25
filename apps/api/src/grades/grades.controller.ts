import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { GradesService } from './grades.service';

@Controller()
export class GradesController {
  constructor(private readonly grades: GradesService) {}

  @Get('workspaces/:id/grades')
  get(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.grades.get(u, id);
  }

  @Patch('workspaces/:id/grades')
  @HttpCode(204)
  profile(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.grades.updateProfile(u, id, body);
  }

  @Post('workspaces/:id/grade-subjects')
  createSubject(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.grades.createSubject(u, id, body);
  }

  /** Alle noch fehlenden Fächer aus dem eigenen Bereich Schule */
  @Post('workspaces/:id/grade-subjects/import')
  @HttpCode(200)
  importSubjects(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.grades.importSubjects(u, id);
  }

  @Patch('grade-subjects/:id')
  @HttpCode(204)
  updateSubject(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.grades.updateSubject(u, id, body);
  }

  @Delete('grade-subjects/:id')
  @HttpCode(204)
  removeSubject(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.grades.removeSubject(u, id);
  }

  @Post('grade-subjects/:id/grades')
  createGrade(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.grades.createGrade(u, id, body);
  }

  @Patch('grade-subjects/:id/grades/:gradeId')
  @HttpCode(204)
  updateGrade(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Param('gradeId', UUID) gradeId: string,
    @Body() body: unknown,
  ) {
    return this.grades.updateGrade(u, id, gradeId, body);
  }

  @Delete('grade-subjects/:id/grades/:gradeId')
  @HttpCode(204)
  removeGrade(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Param('gradeId', UUID) gradeId: string,
  ) {
    return this.grades.removeGrade(u, id, gradeId);
  }
}
