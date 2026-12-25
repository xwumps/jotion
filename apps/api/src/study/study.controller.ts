import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { saveStudyPlanSchema } from '@jotion/shared';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { parse } from '../common/validation';
import { StudyService } from './study.service';

/** Lernplan: offene Lernzeiten lesen, neuen Plan in die eigene Datenbank "Lernplan" schreiben. */
@Controller('workspaces/:id/study-plan')
export class StudyController {
  constructor(private readonly study: StudyService) {}

  @Get()
  get(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.study.get(u, id);
  }

  @Post()
  save(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.study.save(u, id, parse(saveStudyPlanSchema, body));
  }
}
