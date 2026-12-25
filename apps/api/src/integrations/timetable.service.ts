import { Injectable } from '@nestjs/common';
import type { SchoolArea } from '@jotion/db';
import { LESSON_STATUS, SYNC_STATUS_REMOVED } from '@jotion/integrations';
import { addDays, dayInZone, safeTimeZone, valueDay } from '@jotion/query';
import {
  announcesExam,
  dateValueMs,
  isBreakLesson,
  queryRowsSchema,
  ROW_PAGE_MAX,
  SUBJECT_COLORS,
  subjectLabel,
  timetableQuerySchema,
  type DateValue,
  type LessonState,
  type RowDto,
  type SchoolAgendaDto,
  type SchoolAreaListItemDto,
  type SchoolDatabase,
  type SchoolExamItemDto,
  type SchoolHolidayDto,
  type SchoolSubjectDto,
  type SubjectColor,
  type TimetableDto,
  type TimetableLessonDto,
} from '@jotion/shared';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { DatabaseAccessService } from '../databases/database-access';
import { RowsService } from '../databases/rows.service';
import { PrismaService } from '../infra/prisma.service';
import { atLeast, PermissionService } from '../permissions/permission.service';
import { SchoolAreaService } from './school-area.service';

/** Grau gibt es nur für Pausen von selbst */
const AUTO_COLORS = SUBJECT_COLORS.filter((c) => c !== 'gray');

const STATES: Record<string, LessonState> = {
  [LESSON_STATUS.normal]: 'normal',
  [LESSON_STATUS.cancelled]: 'cancelled',
  [LESSON_STATUS.substitution]: 'substitution',
  [LESSON_STATUS.roomChange]: 'roomChange',
  [LESSON_STATUS.additional]: 'additional',
  [LESSON_STATUS.exam]: 'exam',
};

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const ids = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);

/** Zeitraum eines Datumswerts in der Zeitzone des Betrachters */
function span(v: unknown, tz: string) {
  const d = v as DateValue | undefined;
  if (!d?.start) return null;
  const start = dateValueMs(d.start, d.hasTime);
  if (Number.isNaN(start)) return null;
  const end = d.end ? dateValueMs(d.end, d.hasTime) : start;
  return {
    start,
    end: Math.max(start, end),
    hasTime: Boolean(d.hasTime),
    day: valueDay(start, Boolean(d.hasTime), tz),
    endDay: valueDay(end, Boolean(d.hasTime), tz),
  };
}

type Lesson = TimetableLessonDto & { startMs: number; endMs: number; editedAt: string };

/**
 * Stundenplan und Schul-Karten: liest die Datenbanken eines Schulbereichs und liefert sie fertig
 * für die Anzeige. Rechte prüfen die Zeilen-Dienste; eine Datenbank, die der Nutzer nicht sehen
 * darf oder die gelöscht ist, zählt als leer.
 */
@Injectable()
export class TimetableService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly access: DatabaseAccessService,
    private readonly rows: RowsService,
    private readonly school: SchoolAreaService,
  ) {}

  /** Alle Schulbereiche eines Workspace, deren Seite der Nutzer sehen darf */
  async list(user: AuthUser, workspaceId: string): Promise<SchoolAreaListItemDto[]> {
    await this.perms.requireMember(user.id, workspaceId);
    const areas = await this.prisma.client.schoolArea.findMany({
      where: { workspaceId, page: { deletedAt: null } },
      include: { page: { select: { title: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const out: SchoolAreaListItemDto[] = [];
    for (const a of areas) {
      if (await this.perms.requirePage(user.id, a.pageId).catch(() => null))
        out.push({ id: a.id, pageId: a.pageId, title: a.page.title });
    }
    return out;
  }

  async timetable(user: AuthUser, areaId: string, query: unknown): Promise<TimetableDto> {
    const input = parse(timetableQuerySchema, query);
    const tz = safeTimeZone(input.tz);
    const area = await this.school.requireArea(user, areaId);
    const { page, level } = await this.perms.requirePage(user.id, area.pageId);
    const today = dayInZone(Date.now(), tz);
    const [subjects, lessons, upcoming, last, holidays] = await Promise.all([
      this.subjects(user, area),
      this.lessons(user, area, tz, input.from, input.to),
      // Reicht über Ferien hinweg bis zum Ende des Plans
      this.lessons(user, area, tz, today, addDays(today, 120)),
      this.lastDay(user, area, tz),
      this.holidays(user, area, tz, input.from, input.to),
    ]);
    await this.attach(user, area, tz, lessons, input.from, input.to);
    const now = Date.now();
    const next = upcoming.find((l) => l.endMs > now && l.state !== 'cancelled');
    return {
      areaId: area.id,
      pageId: area.pageId,
      title: page.title,
      canEdit: atLeast(level, 'edit') && !page.deletedAt,
      lessons: lessons.map(({ startMs: _s, endMs: _e, editedAt: _m, ...l }) => l),
      subjects,
      holidays,
      nextSchoolDay: next?.day ?? null,
      lastDay: last,
      sync: await this.sync(user, area),
    };
  }

  /** Offene Hausaufgaben und kommende Klausuren */
  async agenda(user: AuthUser, areaId: string, tzInput?: string): Promise<SchoolAgendaDto> {
    const tz = safeTimeZone(tzInput);
    const area = await this.school.requireArea(user, areaId);
    const { page, level } = await this.perms.requirePage(user.id, area.pageId);
    const today = dayInZone(Date.now(), tz);
    const [subjects, homework, exams, lessons] = await Promise.all([
      this.subjects(user, area),
      this.read(user, area, 'homework'),
      this.read(user, area, 'exams'),
      this.lessons(user, area, tz, today, addDays(today, 120)),
    ]);
    const p = (db: SchoolDatabase, ref: string) => this.school.prop(area, db, ref) ?? '';
    const now = Date.now();
    const entries: (SchoolExamItemDto & { ms: number })[] = [];
    for (const r of exams) {
      const s = span(r.values[p('exams', 'date')], tz);
      if (!s || (s.hasTime ? s.end < now : s.endDay < today)) continue;
      if (await this.removed(area, 'exams', r)) continue;
      entries.push({
        id: r.id,
        title: r.title,
        subjectId: ids(r.values[p('exams', 'subject')])[0] ?? null,
        day: s.day,
        start: s.hasTime ? new Date(s.start).toISOString() : null,
        topics: text(r.values[p('exams', 'topics')]),
        source: 'exam',
        ms: s.start,
      });
    }
    // Klausuren, die nur im Stundenplan stehen (Doppelstunden einmal)
    for (const l of lessons) {
      if (l.state !== 'exam' || l.endMs < now) continue;
      if (entries.some((e) => e.day === l.day && e.subjectId === l.subjectId)) continue;
      entries.push({
        id: l.id,
        title: l.title,
        subjectId: l.subjectId,
        day: l.day,
        start: l.start,
        topics: '',
        source: 'lesson',
        ms: l.startMs,
      });
    }
    return {
      areaId: area.id,
      canEdit: atLeast(level, 'edit') && !page.deletedAt,
      databases: {
        homework: this.school.databases(area).homework,
        exams: this.school.databases(area).exams,
      },
      doneProperty: p('homework', 'done') || null,
      subjects,
      homework: homework
        .filter((r) => r.values[p('homework', 'done')] !== true)
        .map((r) => ({
          id: r.id,
          title: r.title,
          subjectId: ids(r.values[p('homework', 'subject')])[0] ?? null,
          due: span(r.values[p('homework', 'due')], tz)?.day ?? null,
          done: false,
        }))
        .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))
        .slice(0, 100),
      exams: entries
        .sort((a, b) => a.ms - b.ms)
        .slice(0, 100)
        .map(({ ms: _ms, ...e }) => e),
    };
  }

  /**
   * Stunden für ein Kalender-Abo: aus allen Schulbereichen eines Workspace oder nur aus einer
   * Datenbank. Was der Nutzer nicht sehen darf, fehlt.
   */
  async calendarLessons(
    user: AuthUser,
    workspaceId: string,
    from: string,
    to: string,
    databaseId: string | null,
  ): Promise<(TimetableLessonDto & { editedAt: string })[]> {
    const areas = await this.prisma.client.schoolArea.findMany({
      where: { workspaceId, page: { deletedAt: null } },
    });
    const wanted = areas.filter(
      (a) => !databaseId || this.school.databases(a).lessons === databaseId,
    );
    return (await Promise.all(wanted.map((a) => this.lessons(user, a, 'UTC', from, to)))).flat();
  }

  // ------------------------------------------------------------------ Daten lesen

  private read(user: AuthUser, area: SchoolArea, db: SchoolDatabase): Promise<RowDto[]> {
    return this.school.allRows(user, this.school.databases(area)[db]).catch(() => []);
  }

  /** Fächer mit Kurzname und Farbe; die automatische Farbe folgt der Reihenfolge des Anlegens */
  private async subjects(user: AuthUser, area: SchoolArea): Promise<SchoolSubjectDto[]> {
    const rows = await this.read(user, area, 'subjects');
    const own = area.subjectColors as Record<string, SubjectColor>;
    const short = this.school.prop(area, 'subjects', 'short') ?? '';
    let next = 0;
    return rows
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
      .map((r) => {
        const title = subjectLabel(r.title);
        const auto = isBreakLesson(title) ? 'gray' : AUTO_COLORS[next++ % AUTO_COLORS.length]!;
        const chosen = own?.[r.id];
        return {
          id: r.id,
          title,
          short: subjectLabel(text(r.values[short])) || title,
          color: chosen && SUBJECT_COLORS.includes(chosen) ? chosen : auto,
        };
      });
  }

  /** Namen der Auswahl-Optionen einer Spalte */
  private async optionNames(area: SchoolArea, db: SchoolDatabase, ref: string) {
    const pid = this.school.prop(area, db, ref);
    const props = await this.access.properties(this.school.databases(area)[db]);
    const cfg = props.find((p) => p.id === pid)?.config as {
      options?: { id: string; name: string }[];
    } | null;
    return new Map((cfg?.options ?? []).map((o) => [o.id, o.name]));
  }

  private async removed(area: SchoolArea, db: SchoolDatabase, row: RowDto): Promise<boolean> {
    const v = row.values[this.school.prop(area, db, 'syncStatus') ?? ''];
    if (typeof v !== 'string') return false;
    return (await this.optionNames(area, db, 'syncStatus')).get(v) === SYNC_STATUS_REMOVED;
  }

  /** Stunden im Zeitraum, nach Beginn sortiert; aus dem Plan genommene fehlen */
  private async lessons(
    user: AuthUser,
    area: SchoolArea,
    tz: string,
    from: string,
    to: string,
  ): Promise<Lesson[]> {
    const db = this.school.databases(area).lessons;
    const p = (ref: string) => this.school.prop(area, 'lessons', ref) ?? '';
    const rows: RowDto[] = [];
    let cursor: string | null = null;
    try {
      do {
        const res = await this.rows.query(
          user,
          db,
          queryRowsSchema.parse({
            limit: ROW_PAGE_MAX,
            cursor,
            filter: null,
            sorts: [{ propertyId: p('date'), direction: 'asc' }],
            dateRange: { startPropertyId: p('date'), from, to },
            timeZone: tz,
          }),
        );
        rows.push(...res.rows);
        cursor = res.nextCursor;
      } while (cursor && rows.length < 2000);
    } catch {
      return [];
    }
    if (!rows.length) return [];
    const [statuses, syncStates] = await Promise.all([
      this.optionNames(area, 'lessons', 'status'),
      this.optionNames(area, 'lessons', 'syncStatus'),
    ]);
    const out: Lesson[] = [];
    for (const r of rows) {
      const s = span(r.values[p('date')], tz);
      if (!s?.hasTime || s.day < from || s.day > to) continue;
      if (syncStates.get(text(r.values[p('syncStatus')])) === SYNC_STATUS_REMOVED) continue;
      const substitution = text(r.values[p('substitution')]);
      const info = text(r.values[p('info')]);
      let state = STATES[statuses.get(text(r.values[p('status')])) ?? ''] ?? 'normal';
      if (state !== 'cancelled' && (announcesExam(substitution) || announcesExam(info)))
        state = 'exam';
      else if (state === 'normal' && (substitution || info)) state = 'note';
      const period = r.values[p('period')];
      out.push({
        id: r.id,
        title: subjectLabel(r.title),
        start: new Date(s.start).toISOString(),
        end: new Date(s.end).toISOString(),
        startMs: s.start,
        endMs: s.end,
        editedAt: r.lastEditedAt,
        day: s.day,
        period: typeof period === 'number' ? period : null,
        subjectId: ids(r.values[p('subject')])[0] ?? null,
        state,
        teacher: text(r.values[p('teacher')]),
        room: text(r.values[p('room')]),
        originalTeacher: text(r.values[p('originalTeacher')]),
        originalRoom: text(r.values[p('originalRoom')]),
        substitution,
        info,
        homework: [],
        exams: [],
      });
    }
    return out.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  }

  private async lastDay(user: AuthUser, area: SchoolArea, tz: string): Promise<string | null> {
    const date = this.school.prop(area, 'lessons', 'date') ?? '';
    const res = await this.rows
      .query(
        user,
        this.school.databases(area).lessons,
        queryRowsSchema.parse({
          limit: 1,
          filter: {
            type: 'group',
            op: 'and',
            children: [{ type: 'condition', propertyId: date, operator: 'is_not_empty' }],
          },
          sorts: [{ propertyId: date, direction: 'desc' }],
          timeZone: tz,
        }),
      )
      .catch(() => null);
    return span(res?.rows[0]?.values[date], tz)?.day ?? null;
  }

  private async holidays(
    user: AuthUser,
    area: SchoolArea,
    tz: string,
    from: string,
    to: string,
  ): Promise<SchoolHolidayDto[]> {
    const date = this.school.prop(area, 'holidays', 'date') ?? '';
    return (await this.read(user, area, 'holidays'))
      .map((r) => ({ title: r.title, s: span(r.values[date], tz) }))
      .filter((h) => h.s && h.s.day <= to && h.s.endDay >= from)
      .map((h) => ({ title: h.title, start: h.s!.day, end: h.s!.endDay }))
      .sort((a, b) => a.start.localeCompare(b.start));
  }

  /** Fällige Hausaufgaben und eingetragene Klausuren an ihre Stunde hängen */
  private async attach(
    user: AuthUser,
    area: SchoolArea,
    tz: string,
    lessons: Lesson[],
    from: string,
    to: string,
  ): Promise<void> {
    if (!lessons.length) return;
    const p = (db: SchoolDatabase, ref: string) => this.school.prop(area, db, ref) ?? '';
    const [homework, exams] = await Promise.all([
      this.read(user, area, 'homework'),
      this.read(user, area, 'exams'),
    ]);
    const byId = new Map(lessons.map((l) => [l.id, l]));
    const sameSubject = (day: string, subject: string | undefined) =>
      lessons.filter((l) => l.day === day && l.subjectId && l.subjectId === subject);
    for (const r of homework) {
      const day = span(r.values[p('homework', 'due')], tz)?.day;
      const linked = byId.get(ids(r.values[p('homework', 'dueIn')])[0] ?? '');
      // Das Datum gilt, wenn es nachträglich verschoben wurde
      const target =
        linked && (!day || linked.day === day)
          ? linked
          : day && day >= from && day <= to
            ? sameSubject(day, ids(r.values[p('homework', 'subject')])[0])[0]
            : undefined;
      target?.homework.push({
        id: r.id,
        title: r.title,
        done: r.values[p('homework', 'done')] === true,
      });
    }
    for (const r of exams) {
      const s = span(r.values[p('exams', 'date')], tz);
      if (!s || s.day < from || s.day > to || (await this.removed(area, 'exams', r))) continue;
      const hits = sameSubject(s.day, ids(r.values[p('exams', 'subject')])[0]).filter(
        (l) => !s.hasTime || (l.startMs < Math.max(s.end, s.start + 1) && l.endMs > s.start),
      );
      for (const l of hits) {
        l.exams.push({ id: r.id, title: r.title });
        if (l.state === 'normal' || l.state === 'note') l.state = 'exam';
      }
    }
  }

  private async sync(user: AuthUser, area: SchoolArea): Promise<TimetableDto['sync']> {
    if (!area.connectionId) return null;
    const c = await this.prisma.client.integrationConnection.findUnique({
      where: { id: area.connectionId },
      include: { sources: { where: { remoteId: 'lessons' }, select: { lastSyncedAt: true } } },
    });
    if (!c) return null;
    const own = c.ownerId === user.id;
    return {
      connectionId: c.id,
      lastSyncedAt: (c.sources[0]?.lastSyncedAt ?? c.lastSyncAt)?.toISOString() ?? null,
      // Meldungen der Verbindung gehen nur die Person etwas an, der sie gehört
      error: own && c.status === 'error' ? (c.statusMessage ?? 'Fehler') : null,
      canSync: own,
    };
  }
}
