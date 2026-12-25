import { Injectable } from '@nestjs/common';
import { Prisma, type Grade, type GradeSubject } from '@jotion/db';
import {
  abiSchema,
  convertAverage,
  createGradeSchema,
  createGradeSubjectSchema,
  MAX_GRADE_SUBJECTS,
  updateGradeProfileSchema,
  updateGradeSchema,
  updateGradeSubjectSchema,
  type GradeDto,
  type GradeKind,
  type GradesDto,
  type GradeScale,
  type GradeSubjectDto,
  type KindWeights,
} from '@jotion/shared';
import { AppError, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';
import { SchoolGradesService, type SchoolData } from './school-grades.service';

const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const json = (v: object | null) => (v ? (v as Prisma.InputJsonValue) : Prisma.DbNull);

/**
 * Noten gehören immer genau einer Person: Jede Abfrage enthält ihre ID, fremde Einträge sind 404,
 * auch für Owner und Admins.
 */
@Injectable()
export class GradesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
    private readonly school: SchoolGradesService,
  ) {}

  async get(user: AuthUser, workspaceId: string): Promise<GradesDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const where = { userId: user.id, workspaceId };
    const [profile, subjects, areas] = await Promise.all([
      this.prisma.client.gradeProfile.findUnique({ where: { userId_workspaceId: where } }),
      this.prisma.client.gradeSubject.findMany({ where, include: { grades: true } }),
      this.school.areas(user, workspaceId),
    ]);
    const bySchoolRow = new Map(subjects.map((s) => [s.schoolRowId, s]));
    const linked = new Map(areas.flatMap((a) => a.subjects.map((s) => [s.id, s] as const)));
    const fromSchool = subjects.some((s) => s.schoolRowId && linked.has(s.schoolRowId))
      ? (await Promise.all(areas.map((a) => this.school.grades(user, a.area)))).flat()
      : [];
    const grades: GradeDto[] = [
      ...subjects.flatMap((s) => s.grades.map(gradeDto)),
      ...fromSchool.flatMap(({ subjects: rows, ...g }) => {
        const subject = rows.map((r) => bySchoolRow.get(r)).find(Boolean);
        return subject ? [{ ...g, subjectId: subject.id }] : [];
      }),
    ];
    const abi = abiSchema.safeParse(profile?.abi);
    return {
      scale: (profile?.scale ?? areas[0]?.area.gradeScale ?? '1-6') as GradeScale,
      abi: abi.success ? abi.data : null,
      subjects: subjects
        .map((s): GradeSubjectDto => {
          const row = s.schoolRowId ? linked.get(s.schoolRowId) : undefined;
          return {
            id: s.id,
            name: row?.title ?? s.name,
            color: row?.color ?? s.color,
            weights: s.weights as KindWeights | null,
            target: s.target,
            counts: s.counts,
            schoolRowId: row ? row.id : null,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'de')),
      grades: grades.sort((a, b) => (a.day ?? '').localeCompare(b.day ?? '')),
      school: {
        missing: [...linked.keys()].filter((id) => !bySchoolRow.has(id)).length,
        shared: areas.some((a) => !a.own),
      },
    };
  }

  /** Notensystem oder Abi-Rechner; beim Wechsel des Systems rechnen die Ziele mit um */
  async updateProfile(user: AuthUser, workspaceId: string, body: unknown): Promise<void> {
    await this.perms.requireMember(user.id, workspaceId);
    const { scale, abi } = parse(updateGradeProfileSchema, body);
    const where = { userId: user.id, workspaceId };
    // Ohne eigene Wahl gilt das System des Bereichs Schule
    const before = (await this.get(user, workspaceId)).scale;
    const data = {
      ...(scale ? { scale } : {}),
      ...(abi !== undefined ? { abi: json(abi) } : {}),
    };
    await this.prisma.client.$transaction(async (tx) => {
      await tx.gradeProfile.upsert({
        where: { userId_workspaceId: where },
        create: { ...where, ...data, scale: scale ?? before },
        update: data,
      });
      if (!scale || scale === before) return;
      for (const s of await tx.gradeSubject.findMany({
        where: { ...where, target: { not: null } },
      }))
        await tx.gradeSubject.update({
          where: { id: s.id },
          data: { target: convertAverage(s.target!, before, scale) },
        });
    });
  }

  // ---------------------------------------------------------------- Fächer

  async createSubject(
    user: AuthUser,
    workspaceId: string,
    body: unknown,
  ): Promise<GradeSubjectDto> {
    await this.perms.requireMember(user.id, workspaceId);
    const input = parse(createGradeSubjectSchema, body);
    await this.requireSpace(user.id, workspaceId, 1);
    const s = await this.prisma.client.gradeSubject.create({
      data: { ...input, weights: json(input.weights), userId: user.id, workspaceId },
    });
    return {
      id: s.id,
      name: s.name,
      color: s.color,
      weights: input.weights,
      target: s.target,
      counts: s.counts,
      schoolRowId: null,
    };
  }

  async importSubjects(user: AuthUser, workspaceId: string): Promise<{ created: number }> {
    await this.perms.requireMember(user.id, workspaceId);
    const rows = (await this.school.areas(user, workspaceId)).flatMap((a) => a.subjects);
    const known = await this.prisma.client.gradeSubject.findMany({
      where: { userId: user.id, schoolRowId: { in: rows.map((r) => r.id) } },
      select: { schoolRowId: true },
    });
    const missing = rows.filter((r) => !known.some((k) => k.schoolRowId === r.id));
    await this.requireSpace(user.id, workspaceId, missing.length);
    const { count } = await this.prisma.client.gradeSubject.createMany({
      data: missing.map((r) => ({
        userId: user.id,
        workspaceId,
        schoolRowId: r.id,
        // Name und Farbe als Stand für den Fall, dass der Bereich Schule wegfällt
        name: r.title.slice(0, 120) || '-',
        color: r.color,
      })),
      skipDuplicates: true,
    });
    return { created: count };
  }

  private async requireSpace(userId: string, workspaceId: string, more: number) {
    const n = await this.prisma.client.gradeSubject.count({ where: { userId, workspaceId } });
    if (n + more > MAX_GRADE_SUBJECTS)
      throw new AppError('validation_failed', `Höchstens ${MAX_GRADE_SUBJECTS} Fächer`);
  }

  async updateSubject(user: AuthUser, id: string, body: unknown): Promise<void> {
    const { weights, ...rest } = parse(updateGradeSubjectSchema, body);
    await this.own(user, id);
    await this.prisma.client.gradeSubject.update({
      where: { id },
      data: { ...rest, ...(weights !== undefined ? { weights: json(weights) } : {}) },
    });
  }

  /** Noten im Bereich Schule bleiben dort */
  async removeSubject(user: AuthUser, id: string): Promise<void> {
    await this.own(user, id);
    await this.prisma.client.gradeSubject.delete({ where: { id } });
  }

  // ---------------------------------------------------------------- Noten

  /** In den Bereich Schule, wenn das Fach dort steht und niemand sonst ihn sieht, sonst hierher */
  async createGrade(user: AuthUser, subjectId: string, body: unknown): Promise<{ id: string }> {
    const input = parse(createGradeSchema, body);
    const subject = await this.own(user, subjectId);
    const school = await this.schoolOf(user, subject);
    if (school?.own)
      return { id: await this.school.create(user, school.area, subject.schoolRowId!, input) };
    const row = await this.prisma.client.grade.create({
      data: { ...input, day: toDate(input.day), subjectId },
    });
    return { id: row.id };
  }

  async updateGrade(user: AuthUser, subjectId: string, id: string, body: unknown): Promise<void> {
    const input = parse(updateGradeSchema, body);
    const subject = await this.own(user, subjectId);
    const { count } = await this.prisma.client.grade.updateMany({
      where: { id, subjectId },
      data: { ...input, day: input.day ? toDate(input.day) : undefined },
    });
    if (count) return;
    const { area, grade } = await this.schoolGrade(user, subject, id);
    await this.school.update(user, area, id, grade.kind, input);
  }

  async removeGrade(user: AuthUser, subjectId: string, id: string): Promise<void> {
    const subject = await this.own(user, subjectId);
    const { count } = await this.prisma.client.grade.deleteMany({ where: { id, subjectId } });
    if (count) return;
    const { area } = await this.schoolGrade(user, subject, id);
    await this.school.remove(user, area, id);
  }

  // ---------------------------------------------------------------- Hilfen

  private async own(user: AuthUser, id: string): Promise<GradeSubject> {
    const row = await this.prisma.client.gradeSubject.findFirst({ where: { id, userId: user.id } });
    if (!row) throw notFound('Fach');
    await this.perms.requireMember(user.id, row.workspaceId);
    return row;
  }

  private async schoolOf(user: AuthUser, subject: GradeSubject): Promise<SchoolData | undefined> {
    if (!subject.schoolRowId) return undefined;
    const areas = await this.school.areas(user, subject.workspaceId);
    return areas.find((a) => a.subjects.some((s) => s.id === subject.schoolRowId));
  }

  private async schoolGrade(user: AuthUser, subject: GradeSubject, id: string) {
    const area = (await this.schoolOf(user, subject))?.area;
    const grade = area && (await this.school.grades(user, area)).find((g) => g.id === id);
    if (!area || !grade?.subjects.includes(subject.schoolRowId!)) throw notFound('Note');
    return { area, grade };
  }
}

const gradeDto = (g: Grade): GradeDto => ({
  id: g.id,
  subjectId: g.subjectId,
  day: g.day.toISOString().slice(0, 10),
  value: g.value,
  scale: g.scale as GradeScale,
  kind: g.kind as GradeKind,
  weight: g.weight,
  note: g.note,
  school: false,
});
