import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type CardState } from '@jotion/db';
import { cardToPm, extractCards, type Card } from '@jotion/editor/cards';
import { docToJson } from '@jotion/editor/projection';
import { addDays, dayInZone, zonedTime } from '@jotion/query';
import {
  CARD_STATS_WEEKS,
  LEVEL_RANK,
  type AddCardsDto,
  type AddCardsInput,
  type CardOverviewDto,
  type CardReviewDto,
  type CardSessionDto,
  type PageIcon,
  type PageSettings,
  type PermissionLevel,
  type ReviewCardInput,
  type StudyCardDto,
} from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import { CollabService } from '../collab/collab.service';
import { DocStore } from '../collab/doc-store';
import { AppError, forbidden, notFound } from '../common/errors';
import { SERVER_ENV } from '../config/config.module';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';
import { preview, rate, restore } from './scheduler';

/** Karten je Sitzung; danach bietet die Oberfläche "Weiter lernen" an */
const SESSION_MAX = 100;
/** Beim Üben ohne Wertung zählt der ganze Stapel */
const PRACTICE_MAX = 500;
/** So viele Stapel bleiben gelesen im Speicher */
const CACHE_MAX = 100;

interface Deck {
  id: string;
  title: string;
  icon: PageIcon | null;
  level: PermissionLevel;
  locked: boolean;
  /** Ändert sich mit jeder Änderung am Inhalt */
  revision: string;
}

const cardKey = (pageId: string, c: { blockId: string; reverse: boolean }) =>
  `${pageId}|${c.blockId}|${c.reverse}`;

/**
 * Karteikarten. Ein Stapel ist eine Seite mit settings.deck; ihre Karten werden bei Bedarf aus
 * dem Dokument gelesen (auch noch nicht verdichtete Änderungen) und je Stand zwischengespeichert.
 * Lernen darf, wer die Seite lesen darf, immer mit eigenem Stand.
 */
@Injectable()
export class CardsService {
  private readonly cache = new Map<string, { revision: string; cards: Card[] }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly store: DocStore,
    private readonly collab: CollabService,
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
  ) {}

  async overview(userId: string, workspaceId: string): Promise<CardOverviewDto> {
    await this.perms.requireMember(userId, workspaceId);
    const decks = await this.decks(userId, workspaceId);
    const states = await this.states(userId, decks);
    const until = this.endOfToday();
    const out: CardOverviewDto['decks'] = [];
    for (const d of decks) {
      const cards = await this.cardsOf(d);
      const known = cards.map((c) => states.get(cardKey(d.id, c))).filter((s) => !!s);
      out.push({
        pageId: d.id,
        title: d.title,
        icon: d.icon,
        canEdit: LEVEL_RANK[d.level] >= LEVEL_RANK.edit && !d.locked,
        total: cards.length,
        due: known.filter((s) => s.due.getTime() < until).length,
        fresh: cards.length - known.length,
      });
    }
    const [limit, stats] = await Promise.all([
      this.newLimit(userId, workspaceId),
      this.stats(userId, workspaceId),
    ]);
    return { decks: out, ...limit, ...stats };
  }

  /** Karten für heute: fällige zuerst (älteste vorn), dann neue bis zum Tageslimit. */
  async session(
    userId: string,
    workspaceId: string,
    deckId?: string,
    all = false,
  ): Promise<CardSessionDto> {
    await this.perms.requireMember(userId, workspaceId);
    const decks = await this.decks(userId, workspaceId, deckId);
    if (deckId && !decks.length) throw notFound('Stapel');
    const states = await this.states(userId, decks);
    const until = this.endOfToday();
    const now = new Date();
    const due: { deck: Deck; card: Card; state: CardState }[] = [];
    const fresh: { deck: Deck; card: Card }[] = [];
    for (const deck of decks) {
      for (const card of await this.cardsOf(deck)) {
        const state = states.get(cardKey(deck.id, card));
        if (!state) fresh.push({ deck, card });
        else if (all || state.due.getTime() < until) due.push({ deck, card, state });
      }
    }
    const toDto = (x: { deck: Deck; card: Card; state?: CardState }): StudyCardDto => ({
      pageId: x.deck.id,
      deck: x.deck.title,
      blockId: x.card.blockId,
      reverse: x.card.reverse,
      front: x.card.front as unknown as StudyCardDto['front'],
      back: x.card.back as unknown as StudyCardDto['back'],
      isNew: !x.state,
      next: preview(restore(x.state?.fsrs, now), now),
    });
    due.sort((a, b) => a.state.due.getTime() - b.state.due.getTime());
    // Rückrichtungen ans Ende, sonst verrät die Karte davor die Antwort
    fresh.sort((a, b) => Number(a.card.reverse) - Number(b.card.reverse));
    if (all)
      return {
        cards: [...fresh, ...due].slice(0, PRACTICE_MAX).map(toDto),
        open: due.length + fresh.length,
      };
    const { newLeft } = await this.newLimit(userId, workspaceId);
    const queue = [...due, ...fresh.slice(0, newLeft)];
    return { cards: queue.slice(0, SESSION_MAX).map(toDto), open: queue.length };
  }

  async review(userId: string, input: ReviewCardInput): Promise<CardReviewDto> {
    const { page } = await this.perms.requirePage(userId, input.pageId);
    const [deck] = await this.decks(userId, page.workspaceId, page.id);
    const card = deck && (await this.cardsOf(deck)).find((c) => matches(c, input));
    if (!card) throw notFound('Karte');
    const id = {
      userId_pageId_blockId_reverse: {
        userId,
        pageId: page.id,
        blockId: card.blockId,
        reverse: card.reverse,
      },
    };
    const now = new Date();
    return this.prisma.client.$transaction(async (tx) => {
      const before = await tx.cardState.findUnique({ where: id });
      const after = rate(restore(before?.fsrs, now), input.rating, now);
      const data = {
        due: after.due,
        lastReview: now,
        fsrs: JSON.parse(JSON.stringify(after)) as Prisma.InputJsonValue,
      };
      await tx.cardState.upsert({
        where: id,
        create: { ...id.userId_pageId_blockId_reverse, ...data },
        update: data,
      });
      const review = await tx.cardReview.create({
        data: {
          userId,
          workspaceId: page.workspaceId,
          pageId: page.id,
          blockId: card.blockId,
          reverse: card.reverse,
          rating: input.rating,
          previous: before ? (before.fsrs as Prisma.InputJsonValue) : Prisma.DbNull,
          createdAt: now,
        },
      });
      return {
        reviewId: review.id,
        again: after.due.getTime() < this.endOfToday(),
        next: preview(after, now),
      };
    });
  }

  /** Letzte Bewertung einer Karte zurücknehmen, der Stand davor gilt wieder. */
  async undo(userId: string, reviewId: string): Promise<void> {
    await this.prisma.client.$transaction(async (tx) => {
      const review = await tx.cardReview.findFirst({ where: { id: reviewId, userId } });
      if (!review?.pageId) throw notFound('Bewertung');
      const card = {
        userId,
        pageId: review.pageId,
        blockId: review.blockId,
        reverse: review.reverse,
      };
      const newer = await tx.cardReview.findFirst({
        where: { ...card, createdAt: { gt: review.createdAt } },
        select: { id: true },
      });
      if (newer) throw new AppError('conflict', 'Die Karte wurde inzwischen noch einmal gelernt');
      await tx.cardReview.delete({ where: { id: review.id } });
      if (review.previous === null) {
        await tx.cardState.deleteMany({ where: card });
        return;
      }
      const before = restore(review.previous, review.createdAt);
      await tx.cardState.updateMany({
        where: card,
        data: {
          due: before.due,
          lastReview: before.last_review ?? review.createdAt,
          fsrs: review.previous as Prisma.InputJsonValue,
        },
      });
    });
  }

  async setNewPerDay(userId: string, workspaceId: string, newCards: number): Promise<void> {
    await this.perms.requireMember(userId, workspaceId);
    await this.prisma.client.workspaceMember.update({
      where: { workspaceId_userId: { workspaceId, userId } },
      data: { newCards },
    });
  }

  /** Hängt Karten als Blöcke ans Ende der Seite. */
  async add(userId: string, pageId: string, input: AddCardsInput): Promise<AddCardsDto> {
    const { page } = await this.perms.requireEditablePage(userId, pageId);
    if (page.kind !== 'PAGE' && page.kind !== 'DATABASE_ROW')
      throw new AppError('bad_request', 'Karten gehen nur auf normalen Seiten');
    if ((page.settings as PageSettings | null)?.locked) throw forbidden('Seite ist gesperrt');
    await this.collab.appendBlocks(
      page.id,
      input.cards.map((c) => cardToPm({ ...c, line: input.lines })),
      userId,
    );
    return { added: input.cards.length };
  }

  // -------------------------------------------------------------- Helfer

  /** Sichtbare Stapel eines Bereichs, ohne Vorlagen, Archiv und Papierkorb. */
  private async decks(userId: string, workspaceId: string, only?: string): Promise<Deck[]> {
    const rows = await this.prisma.client.$queryRaw<
      (Omit<Deck, 'locked'> & { locked: boolean | null })[]
    >`
      SELECT p.id::text, p.title, p.icon, (p.settings->>'locked')::boolean AS locked,
             jotion_page_level(p.path, p.scope, p.owner_id, p.workspace_id, ${userId}::uuid) AS level,
             concat_ws('.', d.version, (SELECT max(u.id) FROM page_doc_updates u WHERE u.page_id = p.id)) AS revision
        FROM pages p LEFT JOIN page_docs d ON d.page_id = p.id
       WHERE p.workspace_id = ${workspaceId}::uuid AND p.settings->>'deck' = 'true'
         AND p.kind IN ('PAGE', 'DATABASE_ROW')
         AND p.deleted_at IS NULL AND p.archived_at IS NULL AND NOT p.is_template
         ${only ? Prisma.sql`AND p.id = ${only}::uuid` : Prisma.empty}
         AND ${PermissionService.visibleSql(userId)}
       ORDER BY lower(p.title), p.id`;
    return rows.map((r) => ({ ...r, locked: !!r.locked }));
  }

  private async cardsOf(deck: Deck): Promise<Card[]> {
    const hit = this.cache.get(deck.id);
    if (hit?.revision === deck.revision) return hit.cards;
    const doc = await this.store.loadDoc(deck.id);
    const cards = extractCards(docToJson(doc));
    doc.destroy();
    this.cache.delete(deck.id);
    this.cache.set(deck.id, { revision: deck.revision, cards });
    if (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value!);
    return cards;
  }

  private async states(userId: string, decks: Deck[]): Promise<Map<string, CardState>> {
    const rows = await this.prisma.client.cardState.findMany({
      where: { userId, pageId: { in: decks.map((d) => d.id) } },
    });
    return new Map(rows.map((s) => [cardKey(s.pageId, s), s]));
  }

  private today(): string {
    return dayInZone(Date.now(), this.env.JOTION_TIMEZONE);
  }

  /** Was bis Mitternacht fällig wird, ist heute dran, egal zu welcher Uhrzeit. */
  private endOfToday(): number {
    return zonedTime(addDays(this.today(), 1), 0, 0, this.env.JOTION_TIMEZONE);
  }

  private async newLimit(userId: string, workspaceId: string) {
    const start = new Date(zonedTime(this.today(), 0, 0, this.env.JOTION_TIMEZONE));
    const [member, learned] = await Promise.all([
      this.prisma.client.workspaceMember.findUniqueOrThrow({
        where: { workspaceId_userId: { workspaceId, userId } },
        select: { newCards: true },
      }),
      this.prisma.client.cardReview.count({
        where: {
          userId,
          workspaceId,
          createdAt: { gte: start },
          previous: { equals: Prisma.DbNull },
        },
      }),
    ]);
    return { newPerDay: member.newCards, newLeft: Math.max(0, member.newCards - learned) };
  }

  private async stats(
    userId: string,
    workspaceId: string,
  ): Promise<Pick<CardOverviewDto, 'streak' | 'days'>> {
    const rows = await this.prisma.client.$queryRaw<{ day: string; count: number }[]>`
      SELECT to_char(created_at AT TIME ZONE ${this.env.JOTION_TIMEZONE}, 'YYYY-MM-DD') AS day,
             count(*)::int AS count
        FROM card_reviews
       WHERE user_id = ${userId}::uuid AND workspace_id = ${workspaceId}::uuid
       GROUP BY 1`;
    const counts = new Map(rows.map((r) => [r.day, r.count]));
    const today = this.today();
    let streak = 0;
    for (let d = counts.has(today) ? today : addDays(today, -1); counts.has(d); d = addDays(d, -1))
      streak++;
    const n = CARD_STATS_WEEKS * 7;
    const days = Array.from({ length: n }, (_, i) => {
      const day = addDays(today, i - n + 1);
      return { day, count: counts.get(day) ?? 0 };
    });
    return { streak, days };
  }
}

const matches = (c: Card, x: { blockId: string; reverse: boolean }) =>
  c.blockId === x.blockId && c.reverse === x.reverse;
