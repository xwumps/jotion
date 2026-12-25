import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { createBoardSchema } from '@jotion/shared';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { parse } from '../common/validation';
import { BoardsService } from './boards.service';

/** Whiteboards: Übersicht mit Vorschau und Anlegen. Alles Weitere läuft über die Seite selbst. */
@Controller()
export class BoardsController {
  constructor(private readonly boards: BoardsService) {}

  @Get('workspaces/:id/boards')
  list(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.boards.list(u, id);
  }

  @Post('workspaces/:id/boards')
  create(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.boards.create(u, id, parse(createBoardSchema, body));
  }
}
