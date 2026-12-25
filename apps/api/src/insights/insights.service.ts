import { Injectable } from '@nestjs/common';
import { Prisma } from '@jotion/db';
import { addDays, dayInZone, safeTimeZone } from '@jotion/query';
import {
  ACTIVITY_METRICS,
  comparePeriods,
  FOCUS_DAYS,
  focusSessionsSchema,
  insightsQuerySchema,
  insightsSettingsSchema,
  isoWeek,
  periodRange,
  reviewQuerySchema,
  type ActivityDay,
  type FocusDaysDto,
  type InsightPageDto,
  type InsightsDto,
  type ReviewDto,
  type ReviewPeriod,
} from '@jotion/shared';
import { pageHref, PageMarkdownService } from '../ai/page-markdown.service';
import { AppError } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { PagesService } from '../pages/pages.service';
import { PermissionService } from '../permissions/permission.service';
import { DateRowsService } from '../planner/date-rows.service';

const TEXT = {
  de: {
    root: 'Rückblicke',
    week: (w: number, y: number) => `Wochenrückblick KW ${w}/${y}`,
    month: (m: string) => `Monatsrückblick ${m}`,
    locale: 'de-DE',
    head: ['', 'Zeitraum', 'Davor'],
    pages: 'Seiten bearbeitet',
    created: 'Neue Seiten',
    cards: 'Karten gelernt',
    focus: 'Fokus-Minuten',
    habits: 'Gewohnheiten',
    tasks: 'Aufgaben erledigt',
    active: 'Aktive Tage',
    worked: 'Daran habe ich gearbeitet',
    fresh: 'Neu angelegt',
    good: 'Was lief gut?',
    next: 'Was nehme ich mir vor?',
    untitled: 'Ohne Titel',
  },
  en: {
    root: 'Reviews',
    week: (w: number, y: number) => `Weekly review, week ${w}/${y}`,
    month: (m: string) => `Monthly review ${m}`,
    locale: 'en-GB',
    head: ['', 'This period', 'Before'],
    pages: 'Pages edited',
    created: 'New pages',
    cards: 'Cards studied',
    focus: 'Focus minutes',
    habits: 'Habits',
    tasks: 'Tasks done',
    active: 'Active days',
    worked: 'What I worked on',
    fresh: 'Newly created',
    good: 'What went well?',
    next: 'What is next?',
    untitled: 'Untitled',
  },
};

/** Aus einer Verbindung synchronisierte Zeilen sind keine eigene Arbeit */
const NOT_SYNCED = Prisma.sql`NOT EXISTS (SELECT 1 FROM external_entities x WHERE x.row_id = p.id)`;

/**
 * Rückblick, berechnet aus vorhandenen Daten: bearbeitete Seiten (page_edits, per Trigger),
 * Karten-Bewertungen, Haken der Gewohnheiten, erledigte Zeilen und Fokus-Phasen. Alles nur für die
 * Person selbst; Seitentitel nur, solange sie die Seite sehen darf.
 */
@Injectable()
export class InsightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly dates: DateRowsService,
    private readonly pages: PagesService,
    private readonly markdown: PageMarkdownService,
  ) {}

  async get(user: AuthUser, query: unknown): Promise<InsightsDto> {
    const tz = safeTimeZone(parse(insightsQuerySchema, query).tz);
    const today = dayInZone(Date.now(), tz);
    const [days, slots, journal, topPages, me] = await Promise.all([
      this.days(user, tz),
      this.slots(user, tz),
      this.prisma.client.journalEntry.count({ where: { userId: user.id } }),
      this.prisma.client.$queryRaw<InsightPageDto[]>`
        SELECT p.id::text, p.workspace_id::text AS "workspaceId", p.title, p.icon, v.count
          FROM page_visits v JOIN pages p ON p.id = v.page_id AND p.deleted_at IS NULL
          JOIN workspaces w ON w.id = p.workspace_id AND w.deleted_at IS NULL
         WHERE v.user_id = ${user.id}::uuid AND p.kind <> 'SYNCED_BLOCK'
           AND ${PermissionService.visibleSql(user.id)}
         ORDER BY v.count DESC, v.visited_at DESC LIMIT 8`,
      this.prisma.client.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { showLevels: true },
      }),
    ]);
    const since = addDays(today, -89);
    const hours = Array.from({ length: 24 }, () => 0);
    const early = new Set<string>();
    for (const s of slots) {
      if (s.day >= since) hours[s.hour]!++;
      if (s.hour >= 4 && s.hour < 7) early.add(s.day);
    }
    return { today, days, hours, early: early.size, journal, topPages, showLevels: me.showLevels };
  }

  async settings(user: AuthUser, body: unknown): Promise<void> {
    await this.prisma.client.user.update({
      where: { id: user.id },
      data: parse(insightsSettingsSchema, body),
    });
  }

  private async days(user: AuthUser, tz: string): Promise<ActivityDay[]> {
    const local = (column: string) =>
      Prisma.sql`to_char(${Prisma.raw(column)} AT TIME ZONE ${tz}, 'YYYY-MM-DD')`;
    const rows = await this.prisma.client.$queryRaw<{ day: string; metric: string; n: number }[]>`
      SELECT ${local('e.hour')} AS day, 'pages' AS metric, count(DISTINCT e.page_id)::int AS n
        FROM page_edits e
       WHERE e.user_id = ${user.id}::uuid
         AND NOT EXISTS (SELECT 1 FROM external_entities x WHERE x.row_id = e.page_id)
       GROUP BY 1
      UNION ALL
      SELECT ${local('p.created_at')}, 'created', count(*)::int FROM pages p
       WHERE p.created_by_id = ${user.id}::uuid AND p.kind = 'PAGE' GROUP BY 1
      UNION ALL
      SELECT ${local('r.created_at')}, 'cards', count(*)::int FROM card_reviews r
       WHERE r.user_id = ${user.id}::uuid GROUP BY 1
      UNION ALL
      SELECT to_char(c.day, 'YYYY-MM-DD'), 'habits', count(*)::int
        FROM habit_checks c JOIN habits h ON h.id = c.habit_id
       WHERE h.user_id = ${user.id}::uuid GROUP BY 1
      UNION ALL
      SELECT to_char(f.day, 'YYYY-MM-DD'), 'focus', sum(f.minutes)::int FROM focus_sessions f
       WHERE f.user_id = ${user.id}::uuid GROUP BY 1
      UNION ALL
      ${await this.tasksSql(user, local('t.done_at'))}`;
    const out = new Map<string, ActivityDay>();
    for (const r of rows) {
      const d = out.get(r.day) ?? {
        day: r.day,
        pages: 0,
        cards: 0,
        focus: 0,
        habits: 0,
        tasks: 0,
        created: 0,
      };
      d[r.metric as (typeof ACTIVITY_METRICS)[number] | 'created'] = r.n;
      out.set(r.day, d);
    }
    return [...out.values()].sort((a, b) => a.day.localeCompare(b.day));
  }

  /**
   * Erledigte Zeilen ("erledigt" wie in "Mein Tag") an dem Tag, an dem der Haken oder Status
   * gesetzt wurde. Wer abgehakt hat, steht nirgends: Es zählt, wer die Zeile zuletzt geändert hat.
   */
  private async tasksSql(user: AuthUser, day: Prisma.Sql): Promise<Prisma.Sql> {
    const members = await this.prisma.client.workspaceMember.findMany({
      where: { userId: user.id, role: { not: 'GUEST' }, workspace: { deletedAt: null } },
      select: { workspaceId: true },
    });
    const cols = await Promise.all(members.map((m) => this.dates.doneColumns(m.workspaceId)));
    const checkboxes = cols.flatMap((c) => c.checkboxes);
    const options = cols.flatMap((c) => c.options);
    return Prisma.sql`
      SELECT ${day}, 'tasks', count(*)::int
        FROM (SELECT p.id, min(v.updated_at) AS done_at
                FROM property_values v JOIN pages p ON p.id = v.row_id
               WHERE p.last_edited_by_id = ${user.id}::uuid AND p.kind = 'DATABASE_ROW'
                 AND p.deleted_at IS NULL AND ${NOT_SYNCED}
                 AND ((v.property_id = ANY(${checkboxes}::uuid[]) AND v.v_bool)
                      OR v.v_option_ids && ${options}::uuid[])
               GROUP BY p.id) t
       GROUP BY 1`;
  }

  /** Stunden mit Aktivität (Gewohnheiten und Aufgaben haben keine verlässliche Uhrzeit) */
  private slots(user: AuthUser, tz: string) {
    return this.prisma.client.$queryRaw<{ day: string; hour: number }[]>`
      SELECT to_char(s.at, 'YYYY-MM-DD') AS day, extract(hour FROM s.at)::int AS hour
        FROM (
          SELECT hour AT TIME ZONE ${tz} AS at FROM page_edits e
           WHERE user_id = ${user.id}::uuid
             AND NOT EXISTS (SELECT 1 FROM external_entities x WHERE x.row_id = e.page_id)
          UNION ALL
          SELECT created_at AT TIME ZONE ${tz} FROM card_reviews WHERE user_id = ${user.id}::uuid
          UNION ALL
          SELECT ended_at AT TIME ZONE ${tz} FROM focus_sessions
           WHERE user_id = ${user.id}::uuid AND ended_at IS NOT NULL) s
       GROUP BY 1, 2`;
  }

  // ---------------------------------------------------------------- Woche und Monat

  async review(user: AuthUser, query: unknown): Promise<ReviewDto> {
    const { period, day, tz } = parse(reviewQuerySchema, query);
    return this.periodPages(user, period, day, safeTimeZone(tz));
  }

  private async periodPages(
    user: AuthUser,
    period: ReviewPeriod,
    day: string,
    tz: string,
    workspaceId: string | null = null,
  ): Promise<ReviewDto> {
    const { from, to } = periodRange(period, day);
    const inWorkspace = Prisma.sql`JOIN workspaces w ON w.id = p.workspace_id AND w.deleted_at IS NULL
       AND (${workspaceId}::uuid IS NULL OR w.id = ${workspaceId}::uuid)`;
    const [worked, created] = await Promise.all([
      this.prisma.client.$queryRaw<InsightPageDto[]>`
        SELECT p.id::text, p.workspace_id::text AS "workspaceId", p.title, p.icon,
               count(*)::int AS count
          FROM page_edits e JOIN pages p ON p.id = e.page_id AND p.deleted_at IS NULL
          ${inWorkspace}
         WHERE e.user_id = ${user.id}::uuid AND ${NOT_SYNCED}
           AND (e.hour AT TIME ZONE ${tz})::date BETWEEN ${from}::date AND ${to}::date
           AND p.settings->>'review' IS NULL AND ${PermissionService.visibleSql(user.id)}
         GROUP BY p.id ORDER BY count(*) DESC, max(e.hour) DESC, p.id LIMIT 6`,
      this.prisma.client.$queryRaw<InsightPageDto[]>`
        SELECT p.id::text, p.workspace_id::text AS "workspaceId", p.title, p.icon, 1 AS count
          FROM pages p ${inWorkspace}
         WHERE p.created_by_id = ${user.id}::uuid AND p.kind = 'PAGE' AND p.deleted_at IS NULL
           AND (p.created_at AT TIME ZONE ${tz})::date BETWEEN ${from}::date AND ${to}::date
           AND p.settings->>'review' IS NULL AND ${PermissionService.visibleSql(user.id)}
         ORDER BY p.created_at DESC LIMIT 6`,
    ]);
    return { worked, created };
  }

  /** Legt den Rückblick unter "Rückblicke" an; gibt es ihn schon, wird er nur geöffnet. */
  async reviewPage(
    user: AuthUser,
    workspaceId: string,
    body: unknown,
  ): Promise<{ pageId: string; created: boolean }> {
    await this.perms.requireMember(user.id, workspaceId);
    const { period, day, tz: zone } = parse(reviewQuerySchema, body);
    const tz = safeTimeZone(zone);
    const today = dayInZone(Date.now(), tz);
    const { from, to } = periodRange(period, day);
    if (from > today) throw new AppError('validation_failed', 'Der Zeitraum liegt in der Zukunft');
    const { year, week } = isoWeek(day);
    const key = period === 'week' ? `${year}-W${week}` : from.slice(0, 7);
    const existing = await this.findReview(user, workspaceId, key);
    if (existing) return { pageId: existing, created: false };

    const t = TEXT[user.locale === 'en' ? 'en' : 'de'];
    const date = (d: string, opts: Intl.DateTimeFormatOptions) =>
      new Date(`${d}T12:00:00Z`).toLocaleDateString(t.locale, { ...opts, timeZone: 'UTC' });
    const root =
      (await this.findReview(user, workspaceId, 'root')) ??
      (await this.createReview(user, workspaceId, 'root', t.root, null));
    const title =
      period === 'week'
        ? t.week(week, year)
        : t.month(date(from, { month: 'long', year: 'numeric' }));
    const pageId = await this.createReview(user, workspaceId, key, title, root);

    const { now, before } = comparePeriods(await this.days(user, tz), period, day, today);
    const { worked, created } = await this.periodPages(user, period, day, tz, workspaceId);
    const links = (list: InsightPageDto[]) =>
      list.map(
        (p) =>
          `- [${(p.title || t.untitled).replace(/([\\[\]])/g, '\\$1')}](${pageHref(workspaceId, p.id)})`,
      );
    const row = (c: (string | number)[]) => `| ${c.join(' | ')} |`;
    const long = { day: 'numeric', month: 'long', year: 'numeric' } as const;
    await this.markdown.append(
      user,
      pageId,
      [
        `${date(from, long)} - ${date(to, long)}`,
        '',
        row(t.head),
        row(['---', '---', '---']),
        ...(['active', ...ACTIVITY_METRICS, 'created'] as const).map((m) =>
          row([t[m], now[m], before[m]]),
        ),
        ...(worked.length ? ['', `## ${t.worked}`, '', ...links(worked)] : []),
        ...(created.length ? ['', `## ${t.fresh}`, '', ...links(created)] : []),
        '',
        `## ${t.good}`,
        '',
        '- ',
        '',
        `## ${t.next}`,
        '',
        '- [ ] ',
      ].join('\n'),
    );
    return { pageId, created: true };
  }

  private async findReview(user: AuthUser, workspaceId: string, key: string) {
    const rows = await this.prisma.client.$queryRaw<{ id: string }[]>`
      SELECT p.id::text FROM pages p
       WHERE p.workspace_id = ${workspaceId}::uuid AND p.owner_id = ${user.id}::uuid
         AND p.settings->>'review' = ${key} AND p.deleted_at IS NULL
         AND ${PermissionService.visibleSql(user.id)}
       ORDER BY p.created_at LIMIT 1`;
    return rows[0]?.id ?? null;
  }

  private async createReview(
    user: AuthUser,
    workspaceId: string,
    review: string,
    title: string,
    parentId: string | null,
  ): Promise<string> {
    const page = await this.pages.create(user, workspaceId, {
      title,
      icon: { type: 'emoji', value: review === 'root' ? '📈' : '🗓️' },
      ...(parentId ? { parentId } : { scope: 'PRIVATE' as const }),
      insertBlock: true,
    });
    await this.prisma.client.page.update({
      where: { id: page.id },
      data: { settings: { ...page.settings, review } },
    });
    return page.id;
  }

  // ---------------------------------------------------------------- Fokus-Timer

  async focusDays(user: AuthUser): Promise<FocusDaysDto> {
    const rows = await this.prisma.client.focusSession.groupBy({
      by: ['day'],
      where: { userId: user.id, day: { gte: new Date(Date.now() - FOCUS_DAYS * 86_400_000) } },
      _sum: { minutes: true },
    });
    return Object.fromEntries(
      rows.map((r) => [r.day.toISOString().slice(0, 10), r._sum.minutes ?? 0]),
    );
  }

  async addFocus(user: AuthUser, body: unknown): Promise<FocusDaysDto> {
    const { sessions } = parse(focusSessionsSchema, body);
    const limit = Date.now() + 2 * 86_400_000;
    await this.prisma.client.focusSession.createMany({
      data: sessions
        .filter((s) => Date.parse(s.day) < limit)
        .map((s) => ({
          userId: user.id,
          key: s.key,
          day: new Date(`${s.day}T00:00:00Z`),
          endedAt: s.endedAt ? new Date(s.endedAt) : null,
          minutes: s.minutes,
        })),
      skipDuplicates: true,
    });
    return this.focusDays(user);
  }
}
