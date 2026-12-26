import { Injectable } from '@nestjs/common';
import { Prisma, type TrainingExercise, type TrainingPlan, type TrainingWorkout } from '@jotion/db';
import { addDays, dayInZone, safeTimeZone } from '@jotion/query';
import {
  activityEntries,
  builtinExercise,
  createActivitySchema,
  createTrainingExerciseSchema,
  createTrainingPlanSchema,
  DEFAULT_TRAINING_GOAL,
  finishWorkoutSchema,
  MAX_TRAINING_EXERCISES,
  MAX_TRAINING_PLANS,
  MAX_TRAINING_WORKOUTS,
  newTrainingRecords,
  prefillSets,
  setCounts,
  startWorkoutSchema,
  trainingGoalSchema,
  trainingRecords,
  trainingWeeks,
  updateTrainingExerciseSchema,
  updateTrainingPlanSchema,
  updateWorkoutSchema,
  valuesByExercise,
  weekStart,
  type ActivityKind,
  type ExerciseKind,
  type Muscle,
  type TrainingActiveDto,
  type TrainingDto,
  type TrainingEntry,
  type TrainingExerciseDto,
  type TrainingFinishedDto,
  type TrainingPlanDto,
  type TrainingPlanItem,
  type TrainingPointDto,
  type TrainingSummaryDto,
  type TrainingWorkoutDetailDto,
  type TrainingWorkoutDto,
  type WorkoutKind,
} from '@jotion/shared';
import { AppError, notFound } from '../common/errors';
import type { AuthUser } from '../common/request-context';
import { parse } from '../common/validation';
import { PrismaService } from '../infra/prisma.service';
import { PermissionService } from '../permissions/permission.service';

const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (d: Date) => d.toISOString().slice(0, 10);
const json = (v: unknown) => v as Prisma.InputJsonValue;
const MAX_SECONDS = 86_400;

interface Owner {
  userId: string;
  workspaceId: string;
}
type KindOf = (exercise: string) => ExerciseKind | undefined;

/** Trainings gehören immer genau einem Nutzer; andere sehen sie nie, auch keine Owner. */
@Injectable()
export class TrainingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly perms: PermissionService,
  ) {}

  async overview(user: AuthUser, workspaceId: string): Promise<TrainingDto> {
    const owner = await this.owner(user, workspaceId);
    const db = this.prisma.client;
    const [goal, exercises, plans, history, active] = await Promise.all([
      this.goalOf(owner),
      db.trainingExercise.findMany({ where: owner, orderBy: { name: 'asc' } }),
      db.trainingPlan.findMany({ where: owner, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
      this.finished(owner),
      db.trainingWorkout.findFirst({ where: { ...owner, finishedAt: null } }),
    ]);
    const kindOf = kinds(exercises);
    return {
      goal,
      exercises: exercises.map(exerciseDto),
      plans: plans.map(planDto),
      workouts: history.map((w) => workoutDto(w, kindOf)).reverse(),
      active: active && activeDto(active),
      records: trainingRecords(history.map(historyItem), kindOf),
      last: lastSets(history),
    };
  }

  async summary(user: AuthUser, workspaceId: string, tz?: string): Promise<TrainingSummaryDto> {
    const owner = await this.owner(user, workspaceId);
    const today = dayInZone(Date.now(), safeTimeZone(tz));
    const db = this.prisma.client.trainingWorkout;
    const done = { ...owner, finishedAt: { not: null } };
    const [goal, week, any, active] = await Promise.all([
      this.goalOf(owner),
      db.findMany({
        where: { ...done, day: { gte: toDate(weekStart(today)), lte: toDate(today) } },
        select: { day: true },
      }),
      db.findFirst({ where: done, select: { id: true } }),
      db.findFirst({ where: { ...owner, finishedAt: null }, select: { id: true } }),
    ]);
    const days = week.map((w) => toDay(w.day));
    return {
      week: trainingWeeks(days, goal, today).week,
      goal,
      active: !!active,
      started: !!any,
    };
  }

  async history(user: AuthUser, workspaceId: string, exercise: string) {
    const owner = await this.owner(user, workspaceId);
    const kindOf = await this.kindOf(owner);
    if (!kindOf(exercise)) throw notFound('Übung');
    const points: TrainingPointDto[] = [];
    for (const { day, entries } of mergeDays((await this.finished(owner)).map(historyItem))) {
      const mine = entries.filter((e) => e.exercise === exercise);
      const values = valuesByExercise(mine, kindOf)[0]?.values;
      if (values && Object.keys(values).length) points.push({ day, values });
    }
    return points;
  }

  async setGoal(user: AuthUser, workspaceId: string, body: unknown): Promise<void> {
    const owner = await this.owner(user, workspaceId);
    const { perWeek } = parse(trainingGoalSchema, body);
    await this.prisma.client.trainingGoal.upsert({
      where: { userId_workspaceId: owner },
      create: { ...owner, perWeek },
      update: { perWeek },
    });
  }

  /* Eigene Übungen */

  async createExercise(
    user: AuthUser,
    workspaceId: string,
    body: unknown,
  ): Promise<TrainingExerciseDto> {
    const owner = await this.owner(user, workspaceId);
    const input = parse(createTrainingExerciseSchema, body);
    const count = await this.prisma.client.trainingExercise.count({ where: owner });
    if (count >= MAX_TRAINING_EXERCISES)
      throw new AppError('validation_failed', `Höchstens ${MAX_TRAINING_EXERCISES} eigene Übungen`);
    const row = await this.prisma.client.trainingExercise.create({ data: { ...owner, ...input } });
    return exerciseDto(row);
  }

  async updateExercise(user: AuthUser, id: string, body: unknown): Promise<void> {
    const data = parse(updateTrainingExerciseSchema, body);
    await this.ownExercise(user, id);
    await this.prisma.client.trainingExercise.update({ where: { id }, data });
  }

  /** Benutzte Übungen bleiben mit Namen im Verlauf und verschwinden nur aus der Auswahl */
  async removeExercise(user: AuthUser, id: string): Promise<void> {
    const row = await this.ownExercise(user, id);
    const where = { userId: user.id, workspaceId: row.workspaceId };
    const contains = json([{ exercise: id }]);
    const db = this.prisma.client;
    const used =
      (await db.trainingPlan.count({ where: { ...where, items: { array_contains: contains } } })) +
      (await db.trainingWorkout.count({
        where: { ...where, entries: { array_contains: contains } },
      }));
    if (used) await db.trainingExercise.update({ where: { id }, data: { archivedAt: new Date() } });
    else await db.trainingExercise.delete({ where: { id } });
  }

  /* Pläne */

  async createPlan(user: AuthUser, workspaceId: string, body: unknown): Promise<TrainingPlanDto> {
    const owner = await this.owner(user, workspaceId);
    const { name, items } = parse(createTrainingPlanSchema, body);
    await this.requireKnown(owner, items);
    if ((await this.prisma.client.trainingPlan.count({ where: owner })) >= MAX_TRAINING_PLANS)
      throw new AppError('validation_failed', `Höchstens ${MAX_TRAINING_PLANS} Pläne`);
    const row = await this.prisma.client.trainingPlan.create({
      data: { ...owner, name, items: json(items) },
    });
    return planDto(row);
  }

  async updatePlan(user: AuthUser, id: string, body: unknown): Promise<void> {
    const { name, items } = parse(updateTrainingPlanSchema, body);
    const plan = await this.ownPlan(user, id);
    if (items) await this.requireKnown(plan, items);
    await this.prisma.client.trainingPlan.update({
      where: { id },
      data: { name, ...(items && { items: json(items) }) },
    });
  }

  async removePlan(user: AuthUser, id: string): Promise<void> {
    await this.ownPlan(user, id);
    await this.prisma.client.trainingPlan.delete({ where: { id } });
  }

  /* Trainings */

  async start(user: AuthUser, workspaceId: string, body: unknown): Promise<TrainingActiveDto> {
    const owner = await this.owner(user, workspaceId);
    const { planId, name, day } = parse(startWorkoutSchema, body);
    requireDay(day);
    await this.requireSpace(owner);
    let entries: TrainingEntry[] = [];
    if (planId) {
      const plan = await this.prisma.client.trainingPlan.findFirst({
        where: { ...owner, id: planId },
      });
      if (!plan) throw notFound('Plan');
      const kindOf = await this.kindOf(owner);
      const last = lastSets(await this.finished(owner));
      entries = (plan.items as unknown as TrainingPlanItem[]).map((item) => ({
        exercise: item.exercise,
        rest: item.rest,
        sets: prefillSets(kindOf(item.exercise)!, item, last[item.exercise]?.sets),
      }));
    }
    try {
      const row = await this.prisma.client.trainingWorkout.create({
        data: {
          ...owner,
          planId,
          name,
          day: toDate(day),
          kind: 'strength',
          entries: json(entries),
        },
      });
      return activeDto(row);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new AppError('conflict', 'Es läuft schon ein Training');
      throw e;
    }
  }

  async createActivity(
    user: AuthUser,
    workspaceId: string,
    body: unknown,
  ): Promise<TrainingWorkoutDto> {
    const owner = await this.owner(user, workspaceId);
    const { day, ...input } = parse(createActivitySchema, body);
    requireDay(day);
    await this.requireSpace(owner);
    const row = await this.prisma.client.trainingWorkout.create({
      data: { ...owner, ...input, day: toDate(day), finishedAt: new Date() },
    });
    return workoutDto(row, kinds([]));
  }

  async workout(user: AuthUser, id: string): Promise<TrainingWorkoutDetailDto> {
    const row = await this.ownWorkout(user, id);
    return detailDto(row, await this.kindOf(row));
  }

  async updateWorkout(user: AuthUser, id: string, body: unknown): Promise<void> {
    const { entries, day, meters, seconds, ...rest } = parse(updateWorkoutSchema, body);
    const row = await this.ownWorkout(user, id);
    if (day) requireDay(day);
    let saved = entries;
    if (entries) {
      if (row.kind !== 'strength')
        throw new AppError('validation_failed', 'Diese Aktivität hat keine Sätze');
      await this.requireKnown(row, entries);
      if (row.finishedAt) saved = doneOnly(entries, await this.kindOf(row));
    }
    await this.prisma.client.trainingWorkout.update({
      where: { id },
      data: {
        ...rest,
        seconds,
        ...(row.kind !== 'strength' && { meters }),
        ...(day && { day: toDate(day) }),
        ...(saved && { entries: json(saved) }),
      },
    });
  }

  async finish(user: AuthUser, id: string, body: unknown): Promise<TrainingFinishedDto> {
    const input = parse(finishWorkoutSchema, body);
    let row = await this.ownWorkout(user, id);
    const kindOf = await this.kindOf(row);
    if (!row.finishedAt) {
      if (input.entries) await this.requireKnown(row, input.entries);
      const entries = doneOnly(input.entries ?? entriesOf(row), kindOf);
      const now = new Date();
      const seconds = Math.round((now.getTime() - row.startedAt.getTime()) / 1000);
      row = await this.prisma.client.trainingWorkout.update({
        where: { id },
        data: {
          entries: json(entries),
          finishedAt: now,
          seconds: Math.min(MAX_SECONDS, Math.max(1, seconds)),
        },
      });
    }
    // Verglichen wird mit allem davor, damit erneutes Senden dieselben Rekorde meldet
    const all = await this.finished({ userId: user.id, workspaceId: row.workspaceId });
    const before = all.slice(
      0,
      all.findIndex((w) => w.id === id),
    );
    return {
      workout: detailDto(row, kindOf),
      records: newTrainingRecords(
        trainingRecords(before.map(historyItem), kindOf),
        historyItem(row),
        kindOf,
      ),
    };
  }

  async removeWorkout(user: AuthUser, id: string): Promise<void> {
    await this.ownWorkout(user, id);
    await this.prisma.client.trainingWorkout.delete({ where: { id } });
  }

  /* Helfer */

  private async owner(user: AuthUser, workspaceId: string): Promise<Owner> {
    await this.perms.requireMember(user.id, workspaceId);
    return { userId: user.id, workspaceId };
  }

  private async ownExercise(user: AuthUser, id: string): Promise<TrainingExercise> {
    const row = await this.prisma.client.trainingExercise.findFirst({
      where: { id, userId: user.id },
    });
    return this.checked(user, row, 'Übung');
  }
  private async ownPlan(user: AuthUser, id: string): Promise<TrainingPlan> {
    const row = await this.prisma.client.trainingPlan.findFirst({ where: { id, userId: user.id } });
    return this.checked(user, row, 'Plan');
  }
  private async ownWorkout(user: AuthUser, id: string): Promise<TrainingWorkout> {
    const row = await this.prisma.client.trainingWorkout.findFirst({
      where: { id, userId: user.id },
    });
    return this.checked(user, row, 'Training');
  }
  /** Wer den Workspace verlassen hat, kommt auch an die eigenen Einträge nicht mehr */
  private async checked<T extends Owner>(user: AuthUser, row: T | null, what: string): Promise<T> {
    if (!row) throw notFound(what);
    await this.perms.requireMember(user.id, row.workspaceId);
    return row;
  }

  private async goalOf(owner: Owner): Promise<number> {
    const row = await this.prisma.client.trainingGoal.findUnique({
      where: { userId_workspaceId: owner },
    });
    return row?.perWeek ?? DEFAULT_TRAINING_GOAL;
  }

  /** Abgeschlossene Trainings, ältestes zuerst */
  private finished({ userId, workspaceId }: Owner): Promise<TrainingWorkout[]> {
    return this.prisma.client.trainingWorkout.findMany({
      where: { userId, workspaceId, finishedAt: { not: null } },
      orderBy: [{ day: 'asc' }, { startedAt: 'asc' }, { id: 'asc' }],
    });
  }

  private async kindOf({ userId, workspaceId }: Owner): Promise<KindOf> {
    return kinds(
      await this.prisma.client.trainingExercise.findMany({ where: { userId, workspaceId } }),
    );
  }

  private async requireKnown(owner: Owner, list: { exercise: string }[]): Promise<void> {
    if (list.every((e) => builtinExercise(e.exercise))) return;
    const kindOf = await this.kindOf(owner);
    if (list.some((e) => !kindOf(e.exercise)))
      throw new AppError('validation_failed', 'Unbekannte Übung');
  }

  private async requireSpace(owner: Owner): Promise<void> {
    const count = await this.prisma.client.trainingWorkout.count({ where: owner });
    if (count >= MAX_TRAINING_WORKOUTS)
      throw new AppError('validation_failed', `Höchstens ${MAX_TRAINING_WORKOUTS} Trainings`);
  }
}

/** Der heutige Tag des Nutzers kann dem Server um einen Tag voraus sein */
function requireDay(day: string): void {
  if (day > addDays(dayInZone(Date.now(), 'UTC'), 1))
    throw new AppError('validation_failed', 'Der Tag liegt in der Zukunft');
}

const kinds = (own: TrainingExercise[]): KindOf => {
  const map = new Map(own.map((e) => [e.id, e.kind as ExerciseKind]));
  return (key) => builtinExercise(key)?.kind ?? map.get(key);
};
const entriesOf = (w: TrainingWorkout) => w.entries as unknown as TrainingEntry[];

function doneOnly(entries: TrainingEntry[], kindOf: KindOf): TrainingEntry[] {
  const out = entries
    .map((e) => ({ ...e, sets: e.sets.filter((s) => setCounts(kindOf(e.exercise)!, s)) }))
    .filter((e) => e.sets.length);
  if (!out.length) throw new AppError('validation_failed', 'Noch kein Satz abgehakt');
  return out;
}

const historyItem = (w: TrainingWorkout) => ({
  day: toDay(w.day),
  entries: w.kind === 'strength' ? entriesOf(w) : activityEntries(w.kind as ActivityKind, w),
});

/** Mehrere Trainings an einem Tag ergeben im Verlauf einen Punkt */
function mergeDays(items: { day: string; entries: TrainingEntry[] }[]) {
  const days = new Map<string, TrainingEntry[]>();
  for (const { day, entries } of items) days.set(day, [...(days.get(day) ?? []), ...entries]);
  return [...days].map(([day, entries]) => ({ day, entries }));
}

function lastSets(history: TrainingWorkout[]): TrainingDto['last'] {
  const last: TrainingDto['last'] = {};
  for (const w of history) {
    const { day, entries } = historyItem(w);
    // Kommt eine Übung doppelt vor, gilt der erste Block
    for (const e of [...entries].reverse()) last[e.exercise] = { day, sets: e.sets };
  }
  return last;
}

const exerciseDto = (e: TrainingExercise): TrainingExerciseDto => ({
  id: e.id,
  name: e.name,
  muscle: e.muscle as Muscle,
  kind: e.kind as ExerciseKind,
  archived: !!e.archivedAt,
});
const planDto = (p: TrainingPlan): TrainingPlanDto => ({
  id: p.id,
  name: p.name,
  items: p.items as unknown as TrainingPlanItem[],
});
const activeDto = (w: TrainingWorkout): TrainingActiveDto => ({
  id: w.id,
  name: w.name,
  planId: w.planId,
  day: toDay(w.day),
  startedAt: w.startedAt.toISOString(),
  entries: entriesOf(w),
});
function workoutDto(w: TrainingWorkout, kindOf: KindOf): TrainingWorkoutDto {
  const entries = entriesOf(w);
  const volume = valuesByExercise(entries, kindOf).reduce((n, e) => n + (e.values.volume ?? 0), 0);
  return {
    id: w.id,
    kind: w.kind as WorkoutKind,
    name: w.name,
    planId: w.planId,
    day: toDay(w.day),
    seconds: w.seconds,
    meters: w.meters,
    note: w.note,
    sets: entries.reduce((n, e) => n + e.sets.length, 0),
    volume: Math.round(volume),
  };
}
const detailDto = (w: TrainingWorkout, kindOf: KindOf): TrainingWorkoutDetailDto => ({
  ...workoutDto(w, kindOf),
  entries: entriesOf(w),
});
