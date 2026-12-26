import { describe, expect, it } from 'vitest';
import {
  BUILTIN_EXERCISES,
  builtinExercise,
  createTrainingPlanSchema,
  epley,
  newTrainingRecords,
  prefillSets,
  TRAINING_TEMPLATES,
  trainingRecords,
  trainingValues,
  trainingWeeks,
  type TrainingSet,
} from './contracts-training';

const kindOf = (key: string) => builtinExercise(key)?.kind;
const set = (v: Omit<TrainingSet, 'done'>, done = true): TrainingSet => ({ ...v, done });
const day = (d: string, exercise: string, ...sets: TrainingSet[]) => ({
  day: d,
  entries: [{ exercise, rest: 60, sets }],
});

describe('Übungen und Vorlagen', () => {
  it('jeder Schlüssel nur einmal, Vorlagen sind gültige Pläne', () => {
    const keys = BUILTIN_EXERCISES.map((e) => e.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const plan of TRAINING_TEMPLATES.flatMap((t) => t.plans)) {
      expect(createTrainingPlanSchema.safeParse({ name: plan.id, items: plan.items }).success).toBe(
        true,
      );
      for (const i of plan.items) expect(kindOf(i.exercise), i.exercise).toBeDefined();
    }
  });
});

describe('Geschätztes Maximum', () => {
  it('nach Epley, eine Wiederholung ist das Gewicht selbst', () => {
    expect(epley(100, 1)).toBe(100);
    expect(epley(60, 10)).toBe(80);
    expect(epley(62.5, 5)).toBe(72.9);
  });
  it('nicht ohne Gewicht und nicht für lange Sätze', () => {
    expect(epley(0, 5)).toBeNull();
    expect(epley(40, 0)).toBeNull();
    expect(epley(40, 13)).toBeNull();
  });
});

describe('Bestwerte', () => {
  it('Gewicht: schwerster Satz, Maximum und Volumen, offene Sätze zählen nicht', () => {
    const sets = [
      set({ weight: 60, reps: 10 }),
      set({ weight: 70, reps: 2 }),
      set({ weight: 200, reps: 1 }, false),
      set({ weight: 100, reps: 0 }),
    ];
    expect(trainingValues('weight', sets)).toEqual({ weight: 70, e1rm: 80, volume: 740 });
    expect(trainingValues('weight', [set({ reps: 8 })])).toEqual({});
  });
  it('Tempo erst ab einem Kilometer, kleiner ist besser', () => {
    const sets = [set({ meters: 400, seconds: 60 }), set({ meters: 5000, seconds: 1500 })];
    expect(trainingValues('distance', sets)).toEqual({ meters: 5000, pace: 300 });
    expect(
      trainingValues('distance', [...sets, set({ meters: 1000, seconds: 240 })]),
    ).toMatchObject({ pace: 240 });
  });
  it('Rekorde nennen den ersten Tag mit dem Bestwert', () => {
    const history = [
      day('2026-01-01', 'push_up', set({ reps: 10 })),
      day('2026-01-03', 'push_up', set({ reps: 14 })),
      day('2026-01-05', 'push_up', set({ reps: 14 })),
      day('2026-01-05', 'unbekannt', set({ reps: 99 })),
    ];
    expect(trainingRecords(history, kindOf)).toEqual([
      { exercise: 'push_up', metric: 'reps', value: 14, day: '2026-01-03' },
    ]);
  });
  it('neue Rekorde: nicht beim ersten Mal, nicht bei Gleichstand, Gewicht vor Maximum', () => {
    const before = trainingRecords(
      [day('2026-01-01', 'squat', set({ weight: 80, reps: 5 }))],
      kindOf,
    );
    const now = (...sets: TrainingSet[]) =>
      newTrainingRecords(before, day('2026-01-08', 'squat', ...sets), kindOf).map((r) => [
        r.metric,
        r.previous,
        r.value,
      ]);
    expect(now(set({ weight: 80, reps: 5 }))).toEqual([]);
    expect(now(set({ weight: 80, reps: 8 }))).toEqual([['e1rm', 93.3, 101.3]]);
    expect(now(set({ weight: 90, reps: 5 }))).toEqual([['weight', 80, 90]]);
    const first = day('2026-01-08', 'plank', set({ seconds: 60 }));
    expect(newTrainingRecords(before, first, kindOf)).toEqual([]);
  });
});

describe('Vorausfüllen', () => {
  it('Werte vom letzten Mal, fehlende Sätze vom letzten Satz, sonst das Ziel', () => {
    const last = [set({ weight: 40, reps: 10 }), set({ weight: 45, reps: 8 })];
    expect(prefillSets('weight', { sets: 3, target: 12 }, last)).toEqual([
      { weight: 40, reps: 10, done: false },
      { weight: 45, reps: 8, done: false },
      { weight: 45, reps: 8, done: false },
    ]);
    expect(prefillSets('time', { sets: 1, target: 30 }, undefined)).toEqual([
      { seconds: 30, done: false },
    ]);
  });
});

describe('Wochenziel und Serie', () => {
  // 2026-01-05 ist ein Montag
  const days = ['2026-01-05', '2026-01-07', '2026-01-12', '2026-01-18', '2026-01-19'];
  it('mehrere Trainings an einem Tag zählen einmal, Sonntag gehört zur alten Woche', () => {
    expect(trainingWeeks([...days, '2026-01-19'], 2, '2026-01-21')).toEqual({
      week: 1,
      streak: 2,
      best: 2,
    });
  });
  it('die laufende Woche zählt, sobald das Ziel erreicht ist', () => {
    expect(trainingWeeks([...days, '2026-01-20'], 2, '2026-01-21').streak).toBe(3);
  });
  it('eine verpasste Woche beendet die Serie, die beste bleibt', () => {
    expect(trainingWeeks(days, 2, '2026-02-02')).toEqual({ week: 0, streak: 0, best: 2 });
    expect(trainingWeeks([], 3, '2026-02-02')).toEqual({ week: 0, streak: 0, best: 0 });
  });
});
