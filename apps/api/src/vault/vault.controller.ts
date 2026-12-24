import { Controller, Get, Param, Query } from '@nestjs/common';
import { graphQuerySchema } from '@jotion/shared';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { parse } from '../common/validation';
import { GraphService } from './graph.service';
import { LinksService } from './links.service';

/** Wissen vernetzen: Verweise, Graph, Tagesnotizen, Tags. Nur für Mitglieder, nicht für Gäste. */
@Controller()
export class VaultController {
  constructor(
    private readonly links: LinksService,
    private readonly graphs: GraphService,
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
}
