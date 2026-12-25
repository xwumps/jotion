import { Injectable } from '@nestjs/common';
import type { SchoolArea } from '@jotion/db';
import {
  convertGrade,
  createRowSchema,
  isBreakLesson,
  updateRowSchema,
  type DateValue,
  type GradeDto,
  type GradeKind,
  type GradeScale,
  type RowDto,
  type SchoolSubjectDto,
} from '@jotion/shared';
import type { AuthUser } from '../common/request-context';
import { DatabaseAccessService } from '../databases/database-access';
import { RowsService } from '../databases/rows.service';
import { PrismaService } from '../infra/prisma.service';
import { SchoolAreaService } from '../integrations/school-area.service';
import { TimetableService } from '../integrations/timetable.service';

export interface GradeInput {
  day?: string;
  value?: number;
  scale?: GradeScale;
  kind?: GradeKind;
  weight?: number;
  note?: string;
}
export type SchoolGrade = Omit<GradeDto, 'subjectId' | 'day'> & {
  day: string | null;
  /** Zeilen-IDs der Fächer */
  subjects: string[];
};
export interface SchoolData {
  area: SchoolArea;
  subjects: SchoolSubjectDto[];
  /** Nur die Person selbst sieht die Noten dieses Bereichs */
  own: boolean;
}

/** Art aus der Auswahl "Art" der Datenbank "Noten"; ohne Angabe zählt eine Note als schriftlich */
const kindOf = (name: string | undefined): GradeKind =>
  !name || /klausur|arbeit|exam|test/i.test(name)
    ? 'written'
    : /mündlich|oral/i.test(name)
      ? 'oral'
      : 'other';
const PREFERRED: Record<GradeKind, RegExp> = {
  written: /^(klausur|exam)$/i,
  oral: /^(mündlich|oral)$/i,
  other: /^(sonstiges|other)$/i,
};

/**
 * Noten im Bereich Schule. Sie stehen dort in einer normalen Datenbank und bleiben dort: Der
 * Notenmanager liest und schreibt dieselben Zeilen (Rechte prüft der Zeilen-Dienst).
 */
@Injectable()
export class SchoolGradesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly school: SchoolAreaService,
    private readonly timetable: TimetableService,
    private readonly access: DatabaseAccessService,
    private readonly rows: RowsService,
  ) {}

  /** Bereiche Schule, die der Person gehören, mit ihren Fächern (ohne Pausen) */
  async areas(user: AuthUser, workspaceId: string): Promise<SchoolData[]> {
    const areas = await this.prisma.client.schoolArea.findMany({
      where: { workspaceId, page: { ownerId: user.id, deletedAt: null } },
      orderBy: { createdAt: 'asc' },
    });
    return Promise.all(
      areas.map(async (area) => ({
        area,
        own: await this.onlyMine(user.id, this.school.databases(area).grades),
        subjects: (await this.timetable.subjects(user, area)).filter(
          (s) => !isBreakLesson(s.title),
        ),
      })),
    );
  }

  /**
   * Sieht außer der Person niemand die Datenbank? Ein Team-Bereich zählt auch dann als sichtbar,
   * wenn (noch) niemand sonst im Workspace ist.
   */
  private async onlyMine(userId: string, databaseId: string): Promise<boolean> {
    const [row] = await this.prisma.client.$queryRaw<{ own: boolean }[]>`
      SELECT p.scope = 'PRIVATE' AND p.owner_id = ${userId}::uuid
             AND NOT EXISTS (
               SELECT 1 FROM workspace_members m
                WHERE m.workspace_id = p.workspace_id AND m.user_id <> ${userId}::uuid
                  AND jotion_page_level(p.path, p.scope, p.owner_id, p.workspace_id, m.user_id) <> 'none')
             AND NOT EXISTS (
               SELECT 1 FROM share_links l JOIN pages a ON a.id = l.page_id
                WHERE a.path @> p.path AND (l.expires_at IS NULL OR l.expires_at > now())) AS own
        FROM pages p WHERE p.id = ${databaseId}::uuid AND p.deleted_at IS NULL`;
    return row?.own ?? false;
  }

  private async kinds(area: SchoolArea) {
    const props = await this.access.properties(this.school.databases(area).grades);
    const cfg = props.find((p) => p.id === this.school.prop(area, 'grades', 'type'))?.config as {
      options?: { id: string; name: string }[];
    } | null;
    return cfg?.options ?? [];
  }

  async grades(user: AuthUser, area: SchoolArea): Promise<SchoolGrade[]> {
    const prop = (ref: string) => this.school.prop(area, 'grades', ref) ?? '';
    const [rows, kinds] = await Promise.all([
      this.school.allRows(user, this.school.databases(area).grades).catch(() => [] as RowDto[]),
      this.kinds(area).catch(() => []),
    ]);
    return rows.flatMap((r): SchoolGrade[] => {
      const value = r.values[prop('grade')];
      const subjects = r.values[prop('subject')];
      if (typeof value !== 'number' || !Array.isArray(subjects)) return [];
      const weight = r.values[prop('weight')];
      const date = r.values[prop('date')] as DateValue | undefined;
      return [
        {
          id: r.id,
          subjects: subjects as string[],
          day: date?.start?.slice(0, 10) ?? null,
          value,
          scale: area.gradeScale as GradeScale,
          kind: kindOf(kinds.find((k) => k.id === r.values[prop('type')])?.name),
          weight: typeof weight === 'number' && weight >= 0 ? weight : 1,
          note: r.title,
          school: true,
        },
      ];
    });
  }

  private async values(area: SchoolArea, input: GradeInput, before?: GradeKind) {
    const values: Record<string, unknown> = {};
    const set = (ref: string, v: unknown) => {
      const id = this.school.prop(area, 'grades', ref);
      if (id) values[id] = v;
    };
    if (input.value !== undefined)
      set('grade', convertGrade(input.value, input.scale!, area.gradeScale as GradeScale));
    if (input.weight !== undefined) set('weight', input.weight);
    if (input.day) set('date', { start: input.day, end: null, hasTime: false, timeZone: null });
    // Eine genauere Angabe wie "Referat" bleibt stehen, solange die Art dazu passt
    if (input.kind && input.kind !== before) {
      const kinds = await this.kinds(area);
      set('type', kinds.find((k) => PREFERRED[input.kind!].test(k.name))?.id ?? null);
    }
    return { values, set };
  }

  async create(user: AuthUser, area: SchoolArea, subjectRowId: string, input: GradeInput) {
    const { values, set } = await this.values(area, input);
    set('subject', [subjectRowId]);
    const row = await this.rows.create(
      user,
      this.school.databases(area).grades,
      createRowSchema.parse({ title: input.note ?? '', values, templateId: 'none' }),
    );
    return row.id;
  }

  async update(
    user: AuthUser,
    area: SchoolArea,
    rowId: string,
    kind: GradeKind,
    input: GradeInput,
  ) {
    const { values } = await this.values(area, input, kind);
    await this.rows.update(
      user,
      this.school.databases(area).grades,
      rowId,
      updateRowSchema.parse({
        ...(input.note !== undefined ? { title: input.note } : {}),
        values,
      }),
    );
  }

  /** In den Papierkorb, wie beim Löschen in der Datenbank */
  async remove(user: AuthUser, area: SchoolArea, rowId: string) {
    await this.rows.trash(user, this.school.databases(area).grades, { rowIds: [rowId] });
  }
}
