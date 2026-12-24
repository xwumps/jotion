import { Controller, Get, Param } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { LinksService } from './links.service';

/** Wissen vernetzen: Verweise, Graph, Tagesnotizen, Tags. Nur für Mitglieder, nicht für Gäste. */
@Controller()
export class VaultController {
  constructor(private readonly links: LinksService) {}

  @Get('pages/:id/backlinks/context')
  backlinkContext(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.links.context(u, id);
  }

  @Get('pages/:id/unlinked-mentions')
  unlinked(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.links.unlinked(u, id);
  }
}
