import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import {
  addCardsSchema,
  cardSessionSchema,
  cardSettingsSchema,
  reviewCardSchema,
} from '@jotion/shared';
import { CurrentUser, type AuthUser } from '../common/request-context';
import { UUID } from '../common/uuid.pipe';
import { parse } from '../common/validation';
import { CardsService } from './cards.service';

/** Karteikarten: Übersicht, Lernen mit Wiederholung in wachsenden Abständen, Karten eintragen. */
@Controller()
export class CardsController {
  constructor(private readonly cards: CardsService) {}

  @Get('workspaces/:id/cards')
  overview(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.cards.overview(u.id, id);
  }

  @Get('workspaces/:id/cards/session')
  session(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Query() query: unknown) {
    const { deck, all } = parse(cardSessionSchema, query);
    return this.cards.session(u.id, id, deck, !!all);
  }

  @Put('workspaces/:id/cards/settings')
  @HttpCode(204)
  settings(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.cards.setNewPerDay(u.id, id, parse(cardSettingsSchema, body).newPerDay);
  }

  @Post('pages/:id/cards')
  add(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string, @Body() body: unknown) {
    return this.cards.add(u.id, id, parse(addCardsSchema, body));
  }

  @Post('cards/review')
  review(@CurrentUser() u: AuthUser, @Body() body: unknown) {
    return this.cards.review(u.id, parse(reviewCardSchema, body));
  }

  @Delete('cards/reviews/:id')
  @HttpCode(204)
  undo(@CurrentUser() u: AuthUser, @Param('id', UUID) id: string) {
    return this.cards.undo(u.id, id);
  }
}
