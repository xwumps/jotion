import { Injectable } from '@nestjs/common';
import type { SchoolArea } from '@jotion/db';
import {
  queryRowsSchema,
  schoolAreaPatchSchema,
  schoolLessonActionSchema,
  ROW_PAGE_MAX,
  type DateValue,
  type GradeScale,
  type RowDto,
  type SchoolAreaDto,
  type SchoolContextDto,
  type SchoolDatabase,
  type SchoolGradeStats,
  type SchoolGradesDto,
  type SchoolSubjectGradesDto,
} from '@jotion/shared';
import { LESSON_STATUS, SYNC_STATUS_REMOVED } from '@jotion/integrations';
import { AppError, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { DatabaseAccessService } from '../databases/database-access';
import { RowsService } from '../databases/rows.service';
import { PrismaService } from '../infra/prisma.service';
import { atLeast, PermissionService } from '../permissions/permission.service';

type Props = Partial<Record<SchoolDatabase, Record<string, string>>>;

/** Beginn eines Datumswerts in Millisekunden (ganztägig: Mitternacht UTC) */
const startMs = (v: unknown): number | null => {
  const d = v as DateValue | undefined;
  if (!d?.start) return null;
  const ms = Date.parse(d.hasTime ? d.start : `${d.start.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(ms) ? null : ms;
};
const dayOf = (v: unknown): string | null => {
  const d = v as DateValue | undefined;
  if (!d?.start) return null;
  return d.hasTime ? new Date(d.start).toISOString().slice(0, 10) : d.start.slice(0, 10);
};
const ids = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);

function stats(list: { grade: number; weight: number }[]): SchoolGradeStats {
  const weightSum = list.reduce((s, g) => s + g.weight, 0);
  const sum = list.reduce((s, g) => s + g.grade * g.weight, 0);
  return {
    average: weightSum > 0 ? Math.round((sum / weightSum) * 100) / 100 : null,
    sum,
    weightSum,
    count: list.length,
  };
}

/** Halbjahr eines Tages: August bis Januar das erste, Februar bis Juli das zweite */
export function schoolTerm(day: string): { schoolYear: string; term: 1 | 2 } {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  const start = month >= 8 ? year : year - 1;
  const schoolYear = `${start}/${String((start + 1) % 100).padStart(2, '0')}`;
  return { schoolYear, term: month >= 2 && month <= 7 ? 2 : 1 };
}

/**
 * Bereich Schule im Alltag: Hausaufgabe oder Klausur aus einer Stunde anlegen (mit Fach und
 * nächster Stunde des Fachs als Fälligkeit) und Notenschnitte je Fach und Halbjahr.
 * Rechte prüfen die Zeilen-Dienste: lesen, wo gelesen wird, bearbeiten, wo angelegt wird.
 */
@Injectable()
export class SchoolAreaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly access: DatabaseAccessService,
    private readonly rows: RowsService,
  ) {}

  databases(area: SchoolArea) {
    return area.databases as Record<SchoolDatabase, string>;
  }
  prop(area: SchoolArea, db: SchoolDatabase, ref: string): string | undefined {
    return (area.properties as Props)[db]?.[ref];
  }

  /** Bereich laden; ohne Lesezugriff auf seine Seite: 404 */
  async requireArea(user: AuthUser, areaId: string): Promise<SchoolArea> {
    const area = await this.prisma.client.schoolArea.findUnique({ where: { id: areaId } });
    if (!area) throw notFound('Bereich');
    await this.perms.requirePage(user.id, area.pageId).catch(() => {
      throw notFound('Bereich');
    });
    return area;
  }

  /**
   * Bereich Schule einer Verbindung (für die Einstellungen der Verbindung); null, wenn es keinen
   * gibt oder der Nutzer die Seite "Schule" nicht sehen darf.
   */
  async forConnection(
    user: AuthUser,
    workspaceId: string,
    connectionId: string,
  ): Promise<{ area: SchoolAreaDto | null }> {
    await this.perms.requireMember(user.id, workspaceId);
    const areas = await this.prisma.client.schoolArea.findMany({
      where: { workspaceId, connectionId },
      orderBy: { createdAt: 'asc' },
    });
    for (const area of areas) {
      const access = await this.perms.requirePage(user.id, area.pageId).catch(() => null);
      if (!access) continue;
      return { area: this.toDto(area, atLeast(access.level, 'edit')) };
    }
    return { area: null };
  }

  /** Einstellungen des Bereichs ändern (Bearbeiten-Recht auf der Seite "Schule") */
  async update(user: AuthUser, areaId: string, body: unknown): Promise<SchoolAreaDto> {
    const area = await this.requireArea(user, areaId);
    const input = parse(schoolAreaPatchSchema, body);
    await this.perms.requireEditablePage(user.id, area.pageId);
    if (input.subjectColor) {
      const { subjectId, color } = input.subjectColor;
      await this.rows.get(user, this.databases(area).subjects, subjectId);
      // In der Datenbank zusammenführen: zwei Farben kurz nacheinander überschreiben sich nicht
      await this.prisma.client.$executeRaw`
        UPDATE school_areas
           SET subject_colors = (subject_colors - ${subjectId}::text)
                                || ${JSON.stringify(color ? { [subjectId]: color } : {})}::jsonb
         WHERE id = ${area.id}::uuid`;
    }
    const updated = await this.prisma.client.schoolArea.update({
      where: { id: area.id },
      data: { notify: input.notify, eveningHour: input.eveningHour },
    });
    return this.toDto(updated, true);
  }

  private toDto(area: SchoolArea, canEdit: boolean): SchoolAreaDto {
    return {
      id: area.id,
      pageId: area.pageId,
      notify: area.notify,
      eveningHour: area.eveningHour,
      canEdit,
    };
  }

  /**
   * Zu welchem Bereich und welcher Datenbank eine Zeilenseite gehört; null, wenn zu keinem
   * (jede Zeilenseite fragt, daher kein Fehler). Ohne Lesezugriff auf die Seite: 404.
   */
  async context(user: AuthUser, pageId: string): Promise<{ area: SchoolContextDto | null }> {
    const { page } = await this.perms.requirePage(user.id, pageId);
    const dbId = page.kind === 'DATABASE_ROW' ? page.databaseId : null;
    if (!dbId) return { area: null };
    const areas = await this.prisma.client.schoolArea.findMany({
      where: { workspaceId: page.workspaceId },
    });
    for (const area of areas) {
      const dbs = this.databases(area);
      const role = (Object.keys(dbs) as SchoolDatabase[]).find((k) => dbs[k] === dbId);
      if (role)
        return {
          area: {
            areaId: area.id,
            role,
            gradeScale: area.gradeScale as GradeScale,
            databases: dbs,
          },
        };
    }
    return { area: null };
  }

  private async lesson(user: AuthUser, area: SchoolArea, lessonId: string): Promise<RowDto> {
    const lessons = this.databases(area).lessons;
    const row = await this.rows.get(user, lessons, lessonId).catch(() => null);
    if (!row) throw notFound('Stunde');
    return row;
  }

  /** Alle Zeilen einer Datenbank (in Seiten zu ROW_PAGE_MAX) */
  async allRows(user: AuthUser, databaseId: string, filter?: unknown): Promise<RowDto[]> {
    const out: RowDto[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 50; i++) {
      const res = await this.rows.query(
        user,
        databaseId,
        queryRowsSchema.parse({
          limit: ROW_PAGE_MAX,
          cursor,
          sorts: [],
          ...(filter ? { filter } : { filter: null }),
        }),
      );
      out.push(...res.rows);
      if (!res.nextCursor) break;
      cursor = res.nextCursor;
    }
    return out;
  }

  /** Ferien als Tagesbereiche [von, bis] (ohne Lesezugriff: keine) */
  private async holidays(user: AuthUser, area: SchoolArea): Promise<[string, string][]> {
    const pid = this.prop(area, 'holidays', 'date');
    if (!pid) return [];
    const list = await this.allRows(user, this.databases(area).holidays).catch(() => []);
    return list
      .map((r) => r.values[pid] as DateValue | undefined)
      .filter((d): d is DateValue => !!d?.start)
      .map((d) => [d.start.slice(0, 10), (d.end ?? d.start).slice(0, 10)]);
  }

  /**
   * Nächste Stunde desselben Fachs nach der gegebenen: nicht entfallen, nicht in den Ferien.
   * Ohne Fach oder ohne passende Stunde im Plan: null.
   */
  async nextLesson(user: AuthUser, area: SchoolArea, lesson: RowDto): Promise<RowDto | null> {
    const subjectProp = this.prop(area, 'lessons', 'subject');
    const dateProp = this.prop(area, 'lessons', 'date');
    const statusProp = this.prop(area, 'lessons', 'status');
    if (!subjectProp || !dateProp) return null;
    const subject = ids(lesson.values[subjectProp])[0];
    const from = startMs(lesson.values[dateProp]);
    const fromDay = dayOf(lesson.values[dateProp]);
    if (!subject || from === null || !fromDay) return null;
    const lessonsDb = this.databases(area).lessons;
    const props = await this.access.properties(lessonsDb);
    const option = (propertyId: string | undefined, name: string) =>
      (
        props.find((p) => p.id === propertyId)?.config as {
          options?: { id: string; name: string }[];
        } | null
      )?.options?.find((o) => o.name === name)?.id;
    const syncProp = this.prop(area, 'lessons', 'syncStatus');
    const cancelled = option(statusProp, LESSON_STATUS.cancelled);
    const removed = option(syncProp, SYNC_STATUS_REMOVED);
    const candidates = await this.allRows(user, lessonsDb, {
      type: 'group',
      op: 'and',
      children: [
        { type: 'condition', propertyId: subjectProp, operator: 'contains', value: subject },
        {
          type: 'condition',
          propertyId: dateProp,
          operator: 'is_on_or_after',
          value: { kind: 'exact', date: fromDay },
        },
      ],
    });
    const free = await this.holidays(user, area);
    const inHolidays = (day: string) => free.some(([a, b]) => day >= a && day <= b);
    return (
      candidates
        .map((r) => ({ r, ms: startMs(r.values[dateProp]), day: dayOf(r.values[dateProp]) }))
        .filter(
          (x): x is { r: RowDto; ms: number; day: string } =>
            x.ms !== null &&
            x.day !== null &&
            x.r.id !== lesson.id &&
            // Doppelstunde: die zweite Hälfte am selben Tag zählt nicht als nächste Stunde
            x.day > fromDay &&
            !(cancelled && statusProp && x.r.values[statusProp] === cancelled) &&
            // Aus dem Plan genommen, aber wegen eigener Einträge noch da
            !(removed && syncProp && x.r.values[syncProp] === removed) &&
            !inHolidays(x.day),
        )
        .sort((a, b) => a.ms - b.ms)[0]?.r ?? null
    );
  }

  /** Hausaufgabe aus einer Stunde: Fach, "Aufgegeben in", fällig zur nächsten Stunde des Fachs */
  async homework(user: AuthUser, areaId: string, body: unknown): Promise<RowDto> {
    const input = parse(schoolLessonActionSchema, body);
    const area = await this.requireArea(user, areaId);
    const lesson = await this.lesson(user, area, input.lessonId);
    const next = await this.nextLesson(user, area, lesson);
    const values: Record<string, unknown> = {};
    const set = (ref: string, v: unknown) => {
      const pid = this.prop(area, 'homework', ref);
      if (pid) values[pid] = v;
    };
    const subject = ids(lesson.values[this.prop(area, 'lessons', 'subject') ?? ''])[0];
    if (subject) set('subject', [subject]);
    set('givenIn', [lesson.id]);
    if (next) {
      set('dueIn', [next.id]);
      const day = dayOf(next.values[this.prop(area, 'lessons', 'date') ?? '']);
      if (day) set('due', { start: day, end: null, hasTime: false, timeZone: null });
    }
    return this.rows.create(user, this.databases(area).homework, {
      title: input.title,
      values,
      templateId: 'none',
    });
  }

  /** Klausur oder Test in einer Stunde: Fach und Zeit der Stunde */
  async exam(user: AuthUser, areaId: string, body: unknown): Promise<RowDto> {
    const input = parse(schoolLessonActionSchema, body);
    const area = await this.requireArea(user, areaId);
    const lesson = await this.lesson(user, area, input.lessonId);
    const values: Record<string, unknown> = {};
    const subjectId = ids(lesson.values[this.prop(area, 'lessons', 'subject') ?? ''])[0];
    const subjectProp = this.prop(area, 'exams', 'subject');
    if (subjectId && subjectProp) values[subjectProp] = [subjectId];
    const lessonDate = this.prop(area, 'lessons', 'date') ?? '';
    let date = lesson.values[lessonDate] as DateValue | undefined;
    if (date && input.untilLessonId) {
      const until = (await this.lesson(user, area, input.untilLessonId)).values[lessonDate];
      const end = (until as DateValue | undefined)?.end;
      if (end && dayOf(until) === dayOf(date) && end > date.start) date = { ...date, end };
    }
    const dateProp = this.prop(area, 'exams', 'date');
    if (date && dateProp) values[dateProp] = date;
    return this.rows.create(user, this.databases(area).exams, {
      title: input.title,
      values,
      templateId: 'none',
    });
  }

  /** Notenschnitte je Fach (gewichtet, Gewichtung leer = 1) und je Halbjahr */
  async grades(user: AuthUser, areaId: string): Promise<SchoolGradesDto> {
    const area = await this.requireArea(user, areaId);
    const dbs = this.databases(area);
    const gradeProp = this.prop(area, 'grades', 'grade');
    const weightProp = this.prop(area, 'grades', 'weight');
    const subjectProp = this.prop(area, 'grades', 'subject');
    const dateProp = this.prop(area, 'grades', 'date');
    if (!gradeProp || !subjectProp) throw new AppError('validation_failed', 'Spalten fehlen');
    const [subjects, grades] = await Promise.all([
      this.allRows(user, dbs.subjects),
      this.allRows(user, dbs.grades),
    ]);
    const bySubject = new Map<string, { grade: number; weight: number; day: string | null }[]>();
    for (const g of grades) {
      const grade = g.values[gradeProp];
      if (typeof grade !== 'number') continue;
      const w = weightProp ? g.values[weightProp] : undefined;
      const weight = typeof w === 'number' && w >= 0 ? w : 1;
      const day = dateProp ? dayOf(g.values[dateProp]) : null;
      for (const s of ids(g.values[subjectProp])) {
        const list = bySubject.get(s) ?? [];
        list.push({ grade, weight, day });
        bySubject.set(s, list);
      }
    }
    const out: SchoolSubjectGradesDto[] = subjects.map((s) => {
      const list = bySubject.get(s.id) ?? [];
      const terms = new Map<string, { schoolYear: string; term: 1 | 2; list: typeof list }>();
      for (const g of list) {
        if (!g.day) continue;
        const t = schoolTerm(g.day);
        const key = `${t.schoolYear}-${t.term}`;
        const entry = terms.get(key) ?? { ...t, list: [] };
        entry.list.push(g);
        terms.set(key, entry);
      }
      return {
        subjectId: s.id,
        title: s.title,
        ...stats(list),
        terms: [...terms.values()]
          .sort((a, b) => a.schoolYear.localeCompare(b.schoolYear) || a.term - b.term)
          .map((t) => ({ schoolYear: t.schoolYear, term: t.term, ...stats(t.list) })),
      };
    });
    const averages = out.map((s) => s.average).filter((a): a is number => a !== null);
    return {
      gradeScale: area.gradeScale as GradeScale,
      subjects: out.sort((a, b) => a.title.localeCompare(b.title)),
      average: averages.length
        ? Math.round((averages.reduce((x, y) => x + y, 0) / averages.length) * 100) / 100
        : null,
    };
  }
}
