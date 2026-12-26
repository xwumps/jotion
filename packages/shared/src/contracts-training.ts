/** Training: Pläne, laufendes Training und Verlauf, persönlich je Nutzer und Workspace. */
import { z } from 'zod';
import { shiftDay } from './contracts-insights';
import { isoWeekday } from './contracts-habits';

/** Was je Satz gezählt wird: Gewicht und Wiederholungen, nur Wiederholungen, Zeit, Strecke und Zeit */
export const EXERCISE_KINDS = ['weight', 'reps', 'time', 'distance'] as const;
export type ExerciseKind = (typeof EXERCISE_KINDS)[number];
export const MUSCLES = [
  'chest',
  'back',
  'shoulders',
  'arms',
  'legs',
  'core',
  'full',
  'cardio',
] as const;
export type Muscle = (typeof MUSCLES)[number];

/** Eingebaute Übungen; die Namen stehen in den Oberflächentexten (`training.names.<key>`) */
const list = <M extends Muscle>(muscle: M, kinds: Partial<Record<ExerciseKind, string>>) =>
  EXERCISE_KINDS.flatMap((kind) =>
    (kinds[kind]?.split(' ') ?? []).map((key) => ({ key, muscle: muscle as Muscle, kind })),
  );
export const BUILTIN_EXERCISES: { key: string; muscle: Muscle; kind: ExerciseKind }[] = [
  ...list('chest', {
    weight: 'bench_press incline_press dumbbell_press chest_fly',
    reps: 'push_up knee_push_up dips',
  }),
  ...list('back', {
    weight: 'deadlift barbell_row dumbbell_row lat_pulldown cable_row',
    reps: 'pull_up chin_up inverted_row superman',
  }),
  ...list('shoulders', {
    weight: 'overhead_press dumbbell_shoulder_press lateral_raise face_pull',
    reps: 'pike_push_up',
  }),
  ...list('arms', {
    weight: 'biceps_curl hammer_curl triceps_pushdown triceps_extension',
    reps: 'bench_dip',
  }),
  ...list('legs', {
    weight:
      'squat front_squat goblet_squat romanian_deadlift leg_press leg_curl leg_extension calf_raise_weight hip_thrust',
    reps: 'bodyweight_squat lunge step_up glute_bridge calf_raise',
    time: 'wall_sit',
  }),
  ...list('core', {
    reps: 'sit_up crunch leg_raise russian_twist',
    time: 'plank side_plank hollow_hold',
  }),
  ...list('full', {
    weight: 'kettlebell_swing clean_press',
    reps: 'burpee',
    time: 'mountain_climber jumping_jack jump_rope',
  }),
  ...list('cardio', { distance: 'run ride swim row_machine walk' }),
];
const BUILTIN = new Map(BUILTIN_EXERCISES.map((e) => [e.key, e]));
export const builtinExercise = (key: string) => BUILTIN.get(key);

export const MAX_TRAINING_PLANS = 50;
export const MAX_TRAINING_EXERCISES = 200;
export const MAX_TRAINING_WORKOUTS = 5000;
export const MAX_TRAINING_ENTRIES = 30;
export const MAX_TRAINING_SETS = 30;
/** Wochenziel, bis man ein eigenes setzt */
export const DEFAULT_TRAINING_GOAL = 3;
/** Darüber wird die Schätzung nach Epley zu ungenau */
export const E1RM_MAX_REPS = 12;
const DAY_SECONDS = 86_400;

/** Schlüssel einer eingebauten Übung oder ID einer eigenen */
const exerciseKey = z.string().min(1).max(40);
const name = z.string().trim().min(1).max(80);
const rest = z.number().int().min(0).max(900);
const seconds = z.number().int().min(1).max(DAY_SECONDS);
const meters = z.number().int().min(1).max(1_000_000);

export const createTrainingExerciseSchema = z
  .object({ name, muscle: z.enum(MUSCLES), kind: z.enum(EXERCISE_KINDS) })
  .strict();
export type CreateTrainingExerciseInput = z.input<typeof createTrainingExerciseSchema>;
/** Die Art bleibt, sonst passten alte Sätze nicht mehr zur Übung */
export const updateTrainingExerciseSchema = createTrainingExerciseSchema
  .omit({ kind: true })
  .partial()
  .strict();
export type UpdateTrainingExerciseInput = z.input<typeof updateTrainingExerciseSchema>;

export const trainingPlanItemSchema = z
  .object({
    exercise: exerciseKey,
    sets: z.number().int().min(1).max(MAX_TRAINING_SETS),
    /** Je nach Art: Wiederholungen, Sekunden oder Meter */
    target: z.number().int().min(1).max(1_000_000),
    /** Pause nach jedem Satz in Sekunden */
    rest,
  })
  .strict();
export type TrainingPlanItem = z.infer<typeof trainingPlanItemSchema>;

export const createTrainingPlanSchema = z
  .object({ name, items: z.array(trainingPlanItemSchema).min(1).max(MAX_TRAINING_ENTRIES) })
  .strict();
export type CreateTrainingPlanInput = z.input<typeof createTrainingPlanSchema>;
export const updateTrainingPlanSchema = createTrainingPlanSchema.partial().strict();
export type UpdateTrainingPlanInput = z.input<typeof updateTrainingPlanSchema>;

export const trainingSetSchema = z
  .object({
    /** Kilogramm */
    weight: z.number().min(0).max(1000).optional(),
    reps: z.number().int().min(0).max(1000).optional(),
    seconds: seconds.optional(),
    meters: meters.optional(),
    done: z.boolean(),
  })
  .strict();
export type TrainingSet = z.infer<typeof trainingSetSchema>;
export const trainingEntrySchema = z
  .object({
    exercise: exerciseKey,
    rest,
    sets: z.array(trainingSetSchema).max(MAX_TRAINING_SETS),
  })
  .strict();
export type TrainingEntry = z.infer<typeof trainingEntrySchema>;
const entries = z.array(trainingEntrySchema).max(MAX_TRAINING_ENTRIES);

/** `strength` entsteht im Trainingsmodus, die anderen trägt man frei ein */
export const ACTIVITY_KINDS = ['run', 'ride', 'swim', 'sport'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export type WorkoutKind = ActivityKind | 'strength';

export const startWorkoutSchema = z
  .object({ planId: z.uuid().optional(), name, day: z.iso.date() })
  .strict();
export type StartWorkoutInput = z.input<typeof startWorkoutSchema>;

export const createActivitySchema = z
  .object({
    kind: z.enum(ACTIVITY_KINDS),
    name,
    day: z.iso.date(),
    seconds,
    meters: meters.nullable().default(null),
    note: z.string().trim().max(1000).default(''),
  })
  .strict();
export type CreateActivityInput = z.input<typeof createActivitySchema>;

export const updateWorkoutSchema = z
  .object({
    name,
    day: z.iso.date(),
    seconds,
    meters: meters.nullable(),
    note: z.string().trim().max(1000),
    entries,
  })
  .partial()
  .strict();
export type UpdateWorkoutInput = z.input<typeof updateWorkoutSchema>;
export const finishWorkoutSchema = z.object({ entries: entries.optional() }).strict();
export type FinishWorkoutInput = z.input<typeof finishWorkoutSchema>;
export const trainingGoalSchema = z.object({ perWeek: z.number().int().min(1).max(7) }).strict();

export interface TrainingExerciseDto {
  id: string;
  name: string;
  muscle: Muscle;
  kind: ExerciseKind;
  /** Gelöscht, aber noch in Plänen oder im Verlauf */
  archived: boolean;
}
export interface TrainingPlanDto {
  id: string;
  name: string;
  items: TrainingPlanItem[];
}
export interface TrainingWorkoutDto {
  id: string;
  kind: WorkoutKind;
  name: string;
  planId: string | null;
  day: string;
  seconds: number;
  meters: number | null;
  note: string;
  /** Erledigte Sätze */
  sets: number;
  /** Bewegtes Gewicht in Kilogramm */
  volume: number;
}
export interface TrainingWorkoutDetailDto extends TrainingWorkoutDto {
  entries: TrainingEntry[];
}
export interface TrainingActiveDto {
  id: string;
  name: string;
  planId: string | null;
  day: string;
  startedAt: string;
  entries: TrainingEntry[];
}
/** `e1rm`: geschätztes Maximum für eine Wiederholung; `pace`: Sekunden je Kilometer */
export const TRAINING_METRICS = [
  'weight',
  'e1rm',
  'volume',
  'reps',
  'seconds',
  'meters',
  'pace',
] as const;
export type TrainingMetric = (typeof TRAINING_METRICS)[number];
export type TrainingValues = Partial<Record<TrainingMetric, number>>;
export interface TrainingRecordDto {
  exercise: string;
  metric: TrainingMetric;
  value: number;
  day: string;
}
export interface TrainingDto {
  goal: number;
  exercises: TrainingExerciseDto[];
  plans: TrainingPlanDto[];
  /** Abgeschlossene Trainings, neueste zuerst */
  workouts: TrainingWorkoutDto[];
  active: TrainingActiveDto | null;
  records: TrainingRecordDto[];
  /** Sätze vom letzten Mal je Übung */
  last: Record<string, { day: string; sets: TrainingSet[] }>;
}
export interface TrainingFinishedDto {
  workout: TrainingWorkoutDetailDto;
  records: (TrainingRecordDto & { previous: number })[];
}
export interface TrainingPointDto {
  day: string;
  values: TrainingValues;
}
export interface TrainingSummaryDto {
  /** Trainingstage in dieser Woche */
  week: number;
  goal: number;
  active: boolean;
  /** Schon einmal trainiert */
  started: boolean;
}

/* Rechnen: läuft in API und Browser gleich */

/** Geschätztes Maximum nach Epley; null, wenn der Satz dafür zu lang ist */
export function epley(weight: number, reps: number): number | null {
  if (weight <= 0 || reps < 1 || reps > E1RM_MAX_REPS) return null;
  return reps === 1 ? weight : Math.round(weight * (1 + reps / 30) * 10) / 10;
}

/** Zählt der Satz? Ohne Wert zur Art der Übung ist er leer. */
export const setCounts = (kind: ExerciseKind, s: TrainingSet) =>
  s.done &&
  (kind === 'weight' || kind === 'reps'
    ? !!s.reps
    : kind === 'time'
      ? !!s.seconds
      : !!(s.meters || s.seconds));

/** Bestwerte einer Übung in einem Training */
export function trainingValues(kind: ExerciseKind, sets: TrainingSet[]): TrainingValues {
  const out: TrainingValues = {};
  const top = (metric: TrainingMetric, v: number | null | undefined) => {
    if (v && isBetter(metric, v, out[metric])) out[metric] = v;
  };
  for (const s of sets.filter((x) => setCounts(kind, x))) {
    if (kind === 'weight') {
      top('weight', s.weight);
      top('e1rm', epley(s.weight ?? 0, s.reps!));
      const volume = (s.weight ?? 0) * s.reps!;
      if (volume) out.volume = (out.volume ?? 0) + volume;
    } else if (kind === 'reps') top('reps', s.reps);
    else if (kind === 'time') top('seconds', s.seconds);
    else {
      top('meters', s.meters);
      // Unter einem Kilometer sagt das Tempo wenig
      if (s.seconds && (s.meters ?? 0) >= 1000)
        top('pace', Math.round(s.seconds / (s.meters! / 1000)));
    }
  }
  return out;
}

export const isBetter = (metric: TrainingMetric, value: number, than: number | undefined) =>
  than === undefined || (metric === 'pace' ? value < than : value > than);

export interface TrainingHistoryItem {
  day: string;
  entries: TrainingEntry[];
}
type KindOf = (exercise: string) => ExerciseKind | undefined;

/** Freie Aktivität als Übung mit einem Satz: So zählt ein Lauf wie der aus einem Plan */
export function activityEntries(
  kind: ActivityKind,
  values: { seconds: number; meters: number | null },
): TrainingEntry[] {
  if (kind === 'sport') return [];
  const { seconds, meters } = values;
  return [{ exercise: kind, rest: 0, sets: [{ seconds, ...(meters && { meters }), done: true }] }];
}

/** Rekorde je Übung und Wert; `history` älteste zuerst, bei Gleichstand gilt der erste Tag */
export function trainingRecords(history: TrainingHistoryItem[], kindOf: KindOf) {
  const best = new Map<string, TrainingRecordDto>();
  for (const { day, entries } of history)
    for (const { exercise, values } of valuesByExercise(entries, kindOf))
      for (const metric of TRAINING_METRICS) {
        const value = values[metric];
        // Das Volumen hängt vor allem an der Zahl der Sätze und ist deshalb kein Rekord
        if (value === undefined || metric === 'volume') continue;
        const id = `${exercise}:${metric}`;
        if (isBetter(metric, value, best.get(id)?.value))
          best.set(id, { exercise, metric, value, day });
      }
  return [...best.values()];
}

/** Was `workout` gegenüber den bisherigen Rekorden verbessert. Das erste Mal zählt nicht. */
export function newTrainingRecords(
  before: TrainingRecordDto[],
  workout: TrainingHistoryItem,
  kindOf: KindOf,
): TrainingFinishedDto['records'] {
  const found = trainingRecords([workout], kindOf).flatMap((r) => {
    const previous = before.find((b) => b.exercise === r.exercise && b.metric === r.metric)?.value;
    return previous !== undefined && isBetter(r.metric, r.value, previous)
      ? [{ ...r, previous }]
      : [];
  });
  // Mehr Gewicht hebt meist auch das geschätzte Maximum; einmal feiern reicht
  return found.filter(
    (r) =>
      r.metric !== 'e1rm' || !found.some((o) => o.exercise === r.exercise && o.metric === 'weight'),
  );
}

/** Dieselbe Übung kann in einem Training mehrfach vorkommen */
export function valuesByExercise(entries: TrainingEntry[], kindOf: KindOf) {
  const sets = new Map<string, TrainingSet[]>();
  for (const e of entries) sets.set(e.exercise, [...(sets.get(e.exercise) ?? []), ...e.sets]);
  return [...sets].flatMap(([exercise, s]) => {
    const kind = kindOf(exercise);
    return kind ? [{ exercise, values: trainingValues(kind, s) }] : [];
  });
}

/** Sätze für den Start: Werte vom letzten Mal, sonst das Ziel aus dem Plan */
export function prefillSets(
  kind: ExerciseKind,
  item: Pick<TrainingPlanItem, 'sets' | 'target'>,
  last: TrainingSet[] | undefined,
): TrainingSet[] {
  const key = kind === 'time' ? 'seconds' : kind === 'distance' ? 'meters' : 'reps';
  return Array.from({ length: item.sets }, (_, i) => {
    const before = last?.[i] ?? last?.at(-1);
    return { [key]: item.target, ...before, done: false };
  });
}

export interface TrainingWeeks {
  /** Trainingstage in dieser Woche */
  week: number;
  /** Wochen in Folge mit erreichtem Ziel; die laufende zählt mit, sobald es erreicht ist */
  streak: number;
  best: number;
}
export const weekStart = (day: string) => shiftDay(day, 1 - isoWeekday(day));

export function trainingWeeks(days: string[], goal: number, today: string): TrainingWeeks {
  const weeks = new Map<string, number>();
  for (const day of new Set(days)) {
    const w = weekStart(day);
    weeks.set(w, (weeks.get(w) ?? 0) + 1);
  }
  const now = weekStart(today);
  const hit = (w: string) => (weeks.get(w) ?? 0) >= goal;
  let streak = 0;
  for (let w = hit(now) ? now : shiftDay(now, -7); hit(w); w = shiftDay(w, -7)) streak++;
  let best = 0;
  let run = 0;
  let before = '';
  for (const w of [...weeks.keys()].filter(hit).sort()) {
    run = before && shiftDay(before, 7) === w ? run + 1 : 1;
    best = Math.max(best, run);
    before = w;
  }
  return { week: weeks.get(now) ?? 0, streak, best };
}

/** Fertige Pläne zum Übernehmen; Namen stehen unter `training.templates.<id>.<plan>` */
const item = (exercise: string, sets: number, target: number, rest: number): TrainingPlanItem => ({
  exercise,
  sets,
  target,
  rest,
});
export const TRAINING_TEMPLATES: {
  id: 'home' | 'split' | 'running';
  plans: { id: string; items: TrainingPlanItem[] }[];
}[] = [
  {
    id: 'home',
    plans: [
      {
        id: 'full',
        items: [
          item('jumping_jack', 1, 60, 30),
          item('bodyweight_squat', 3, 15, 60),
          item('push_up', 3, 10, 60),
          item('lunge', 3, 12, 60),
          item('superman', 3, 12, 45),
          item('glute_bridge', 3, 15, 45),
          item('plank', 3, 30, 45),
        ],
      },
    ],
  },
  {
    id: 'split',
    plans: [
      {
        id: 'upper',
        items: [
          item('bench_press', 3, 8, 120),
          item('barbell_row', 3, 8, 120),
          item('overhead_press', 3, 10, 90),
          item('lat_pulldown', 3, 10, 90),
          item('biceps_curl', 3, 12, 60),
          item('triceps_pushdown', 3, 12, 60),
        ],
      },
      {
        id: 'lower',
        items: [
          item('squat', 3, 8, 150),
          item('romanian_deadlift', 3, 10, 120),
          item('leg_press', 3, 12, 90),
          item('leg_curl', 3, 12, 60),
          item('calf_raise_weight', 3, 15, 60),
          item('plank', 3, 45, 45),
        ],
      },
    ],
  },
  {
    id: 'running',
    plans: [
      { id: 'easy', items: [item('run', 1, 5000, 0)] },
      {
        id: 'intervals',
        items: [item('walk', 1, 500, 0), item('run', 6, 400, 90), item('walk', 1, 500, 0)],
      },
    ],
  },
];
