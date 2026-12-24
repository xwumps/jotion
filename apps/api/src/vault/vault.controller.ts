import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  graphQuerySchema,
  journalMonthSchema,
  journalSettingsSchema,
  tagPagesQuerySchema,
} from '@jotion/shared';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { parse } from '../common/validation';
import { GraphService } from './graph.service';
import { JournalService } from './journal.service';
import { LinksService } from './links.service';
import { TagsService } from './tags.service';

/** Wissen vernetzen: Verweise, Graph, Tagesnotizen, Tags. Nur für Mitglieder, nicht für Gäste. */
@Controller()
export class VaultController {
  constructor(
    private readonly links: LinksService,
    private readonly graphs: GraphService,
    private readonly journal: JournalService,
    private readonly tags: TagsService,
  ) {}

  @Get('pages/:id/backlinks/context')
  backlinkContext(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.links.context(u, id);
  }

  @Get('pages/:id/unlinked-mentions')
  unlinked(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.links.unlinked(u, id);
  }

  @Get('workspaces/:id/graph')
  graph(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.graphs.graph(u, id, parse(graphQuerySchema, query));
  }

  @Get('workspaces/:id/journal')
  journalOverview(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.journal.overview(u, id, parse(journalMonthSchema, query));
  }

  @Patch('workspaces/:id/journal')
  @HttpCode(204)
  journalSettings(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Body() body: unknown,
  ) {
    return this.journal.setTemplate(u, id, parse(journalSettingsSchema, body));
  }

  /** Öffnet die Tagesnotiz (YYYY-MM-DD) und legt sie bei Bedarf an */
  @Post('workspaces/:id/journal/:day')
  @HttpCode(200)
  journalOpen(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Param('day') day: string,
  ) {
    return this.journal.open(u, id, day);
  }

  @Get('workspaces/:id/tags')
  tagList(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.tags.list(u, id);
  }

  @Get('workspaces/:id/tags/pages')
  tagPages(
    @CurrentUser() u: AuthUser,
    @Param('id', UUID) id: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.tags.pages(u, id, parse(tagPagesQuerySchema, query).tag);
  }
}
