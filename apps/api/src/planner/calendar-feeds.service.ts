import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { writeIcs, type IcsEvent } from '@jotion/integrations';
import { addDays, dayInZone } from '@jotion/query';
import {
  createCalendarFeedSchema,
  type CalendarFeedDto,
  type CalendarFeedsDto,
  type CreatedCalendarFeedDto,
  type PageIcon,
} from '@jotion/shared';
import type { ServerEnv } from '@jotion/shared/env';
import { AppError, forbidden, notFound } from '../common/errors';
import { RateLimitService } from '../common/rate-limit.service';
import type { AuthUser } from '../common/request-context';
import { generateToken, hashToken } from '../common/tokens';
import { parse } from '../common/validation';
import { SERVER_ENV } from '../config/config.module';
import { DatabaseAccessService } from '../databases/database-access';

import { PrismaService } from '../infra/prisma.service';
import { TimetableService } from '../integrations/timetable.service';
import { PermissionService } from '../permissions/permission.service';
import { DateRowsService } from './date-rows.service';

const MAX_FEEDS = 50;
/** Zeitraum: vergangene Termine bleiben eine Weile sichtbar */
const PAST_DAYS = 180;
const FUTURE_DAYS = 730;
const LESSON_PAST_DAYS = 30;
const MAX_EVENTS = 5000;
export const FEED_REFRESH_MINUTES = 15;
const TOUCH_MS = 60_000;

/**
 * Kalender-Abo (iCal): geheime Adresse, unter der Kalender-Apps die Termine eines Nutzers lesen.
 * Gespeichert ist nur der Hash der Adresse. Bei jedem Abruf gelten die aktuellen Rechte der Person,
 * der das Abo gehört; alles Ungültige ist gleich 404.
 */
@Injectable()
export class CalendarFeedsService {
  constructor(
    @Inject(SERVER_ENV) private readonly env: ServerEnv,
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly access: DatabaseAccessService,
    private readonly limits: RateLimitService,
    private readonly dates: DateRowsService,
    private readonly timetable: TimetableService,
  ) {}

  async list(user: AuthUser, workspaceId: string): Promise<CalendarFeedsDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const [feeds, databases] = await Promise.all([
      this.prisma.client.calendarFeed.findMany({
        where: { userId: user.id, workspaceId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.client.$queryRaw<{ id: string; title: string; icon: PageIcon | null }[]>`
        SELECT p.id::text, p.title, p.icon FROM pages p
         WHERE p.workspace_id = ${workspaceId}::uuid AND p.kind = 'DATABASE'
           AND p.deleted_at IS NULL AND p.archived_at IS NULL
           AND EXISTS (SELECT 1 FROM db_properties dp
                        WHERE dp.database_id = p.id AND dp.type = 'date')
           AND ${PermissionService.visibleSql(user.id)}
         ORDER BY lower(p.title), p.id LIMIT 500`,
    ]);
    return {
      feeds: feeds.map((f): CalendarFeedDto => ({
        id: f.id,
        name: f.name,
        databaseId: f.databaseId,
        lastUsedAt: f.lastUsedAt?.toISOString() ?? null,
        createdAt: f.createdAt.toISOString(),
      })),
      databases,
    };
  }

  async create(
    user: AuthUser,
    workspaceId: string,
    body: unknown,
  ): Promise<CreatedCalendarFeedDto> {
    // Sonst könnte ein nur lesendes Token dauerhaften Zugriff anlegen
    if (user.tokenScope) throw forbidden('Abos lassen sich nur in der Oberfläche anlegen');
    await this.perms.requireMember(user.id, workspaceId);
    const input = parse(createCalendarFeedSchema, body);
    let databaseId: string | null = null;
    if (input.databaseId) {
      const { data } = await this.access.requireData(user.id, input.databaseId);
      if (data.page.workspaceId !== workspaceId) throw notFound('Datenbank');
      const props = await this.access.properties(data.db.id);
      if (!props.some((p) => p.type === 'date'))
        throw new AppError('validation_failed', 'Diese Datenbank hat keine Spalte mit Datum');
      databaseId = data.db.id;
    }
    const count = await this.prisma.client.calendarFeed.count({ where: { userId: user.id } });
    if (count >= MAX_FEEDS)
      throw new AppError('validation_failed', `Höchstens ${MAX_FEEDS} Abos je Konto`);
    const token = generateToken();
    const f = await this.prisma.client.calendarFeed.create({
      data: {
        userId: user.id,
        workspaceId,
        databaseId,
        name: input.name,
        tokenHash: hashToken(token),
      },
    });
    return {
      id: f.id,
      name: f.name,
      databaseId,
      lastUsedAt: null,
      createdAt: f.createdAt.toISOString(),
      url: new URL(`/api/calendar/${token}.ics`, this.env.JOTION_PUBLIC_URL).toString(),
    };
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    if (user.tokenScope) throw forbidden('Abos lassen sich nur in der Oberfläche widerrufen');
    const r = await this.prisma.client.calendarFeed.deleteMany({ where: { id, userId: user.id } });
    if (!r.count) throw notFound('Abo');
  }

  /** Öffentlicher Abruf */
  async read(token: string, ip: string): Promise<{ body: string; etag: string }> {
    const missing = async (): Promise<never> => {
      await this.limits.hit(`calendar-miss:${ip}`, 60, 600);
      throw notFound('Kalender');
    };
    if (!/^[\w-]{43}$/.test(token)) return missing();
    const feed = await this.prisma.client.calendarFeed.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true, workspace: { select: { name: true } } },
    });
    if (!feed) return missing();
    await this.limits.hit(`calendar:${feed.id}`, 60, 600);
    const { user: u, workspaceId, databaseId } = feed;
    if (u.disabledAt || !u.approvedAt) throw notFound('Kalender');
    // Aktuelle Rechte: noch Mitglied, Datenbank noch sichtbar und nicht im Papierkorb
    await this.perms.requireMember(u.id, workspaceId);
    const source = databaseId ? await this.access.requireData(u.id, databaseId) : null;
    const user: AuthUser = {
      id: u.id,
      email: u.email,
      name: u.name,
      locale: u.locale,
      sessionId: `calendar:${feed.id}`,
      isAdmin: false,
      tokenScope: 'read',
    };
    const body = writeIcs({
      name: source ? source.data.page.title || 'Jotion' : `Jotion: ${feed.workspace.name}`,
      refreshMinutes: FEED_REFRESH_MINUTES,
      events: await this.events(user, workspaceId, databaseId),
    });
    if (!feed.lastUsedAt || Date.now() - feed.lastUsedAt.getTime() > TOUCH_MS)
      await this.prisma.client.calendarFeed.updateMany({
        where: { id: feed.id },
        data: { lastUsedAt: new Date() },
      });
    return {
      body,
      etag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 27)}"`,
    };
  }

  private async events(
    user: AuthUser,
    workspaceId: string,
    databaseId: string | null,
  ): Promise<IcsEvent[]> {
    const de = (user.locale ?? 'de') !== 'en';
    const untitled = de ? 'Ohne Titel' : 'Untitled';
    const today = dayInZone(Date.now(), 'UTC');
    const to = addDays(today, FUTURE_DAYS);
    const url = (id: string) =>
      new URL(`/w/${workspaceId}/p/${id}`, this.env.JOTION_PUBLIC_URL).toString();
    const [rows, lessons] = await Promise.all([
      this.dates.find(user.id, workspaceId, {
        from: addDays(today, -PAST_DAYS),
        to,
        timeZone: 'UTC',
        limit: MAX_EVENTS,
        without: ['lessons'],
        ...(databaseId ? { databaseId } : {}),
      }),
      this.timetable.calendarLessons(
        user,
        workspaceId,
        addDays(today, -LESSON_PAST_DAYS),
        to,
        databaseId,
      ),
    ]);
    return [
      ...rows.map((r): IcsEvent => ({
        uid: `${r.rowId}-${r.propertyId}@jotion`,
        title: `${r.done ? '✓ ' : ''}${r.title || untitled}`,
        start: r.date.start,
        end: r.date.end,
        allDay: !r.date.hasTime,
        modified: r.editedAt.toISOString(),
        description: `${r.databaseTitle || untitled} · ${r.propertyName}`,
        url: url(r.rowId),
      })),
      ...lessons.map((l): IcsEvent => {
        const cancelled = l.state === 'cancelled';
        return {
          uid: `${l.id}@jotion`,
          // Manche Apps zeigen abgesagte Termine ohne Kennzeichen, deshalb auch im Titel
          title: `${cancelled ? (de ? 'Entfällt: ' : 'Cancelled: ') : ''}${l.title || untitled}`,
          start: l.start,
          end: l.end,
          allDay: false,
          modified: l.editedAt,
          location: l.room,
          description: [l.teacher, l.substitution, l.info].filter(Boolean).join('\n'),
          url: url(l.id),
          cancelled,
        };
      }),
    ];
  }
}
