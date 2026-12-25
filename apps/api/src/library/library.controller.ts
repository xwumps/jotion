import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { LibraryService } from './library.service';

@Controller()
export class LibraryController {
  constructor(private readonly library: LibraryService) {}

  @Get('workspaces/:id/library')
  list(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.library.list(u, id);
  }

  @Get('workspaces/:id/library/summary')
  summary(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.library.summary(u, id);
  }

  @Get('workspaces/:id/library/highlights')
  highlights(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.library.highlights(u, id);
  }

  @Post('workspaces/:id/library')
  create(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.library.create(u, id, body);
  }

  @Put('workspaces/:id/library/goal')
  @HttpCode(204)
  goal(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.library.setGoal(u, id, body);
  }

  @Get('library/:id')
  get(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.library.get(u, id);
  }

  @Patch('library/:id')
  update(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.library.update(u, id, body);
  }

  @Delete('library/:id')
  @HttpCode(204)
  remove(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.library.remove(u, id);
  }

  /** Artikel erneut holen, z. B. weil die Seite beim Speichern nicht erreichbar war */
  @Post('library/:id/fetch')
  @HttpCode(200)
  refetch(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.library.refetch(u, id);
  }

  @Post('library/:id/highlights')
  addHighlight(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.library.addHighlight(u, id, body);
  }

  @Delete('library/:id/highlights/:highlightId')
  @HttpCode(204)
  removeHighlight(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Param('highlightId', UUID) highlightId: string,
  ) {
    return this.library.removeHighlight(u, id, highlightId);
  }

  /** Macht aus dem Eintrag eine private Seite; gibt es sie schon, kommt sie zurück */
  @Post('library/:id/page')
  @HttpCode(200)
  createPage(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.library.createPage(u, id);
  }
}
