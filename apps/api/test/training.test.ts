import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type {
  TrainingActiveDto,
  TrainingDto,
  TrainingFinishedDto,
  TrainingPlanDto,
} from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, Client, createTestApp, resetState, setupOwner } from './helpers';

/** Training: Pläne, laufendes Training, Rekorde und Verlauf; immer persönlich */
let app: NestFastifyApplication;
let owner: Client;
let other: Client;
let ws: string;
const base = () => `/api/workspaces/${ws}/training`;
const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  ({ app } = await createTestApp());
});
afterAll(() => app?.close());
beforeEach(async () => {
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ws = o.workspaceId;
  other = (await addMember(app, owner, ws, 'max@test.local')).client;
});

const overview = async (c = owner) => (await c.get(base())).body as TrainingDto;
const item = { exercise: 'bench_press', sets: 2, target: 8, rest: 90 };
const makePlan = async (items: object[] = [item]) => {
  const res = await owner.post(`${base()}/plans`, { name: 'Oberkörper', items });
  expect(res.status).toBe(201);
  return res.body as TrainingPlanDto;
};
const start = async (planId?: string, day = today) => {
  const res = await owner.post(`${base()}/start`, { planId, name: 'Training', day });
  expect(res.status).toBe(201);
  return res.body as TrainingActiveDto;
};
const finish = async (id: string, entries?: object[]) => {
  const res = await owner.post(`/api/training/workouts/${id}/finish`, { entries });
  expect(res.status).toBe(200);
  return res.body as TrainingFinishedDto;
};
const bench = (...sets: [number, number, boolean?][]) => [
  {
    exercise: 'bench_press',
    rest: 90,
    sets: sets.map(([weight, reps, done = true]) => ({ weight, reps, done })),
  },
];

describe('Pläne und Übungen', () => {
  it('Plan anlegen, ändern und löschen; unbekannte Übung ist ungültig', async () => {
    const plan = await makePlan();
    const patch = await owner.patch(`/api/training/plans/${plan.id}`, { name: 'Neu' });
    expect(patch.status).toBe(204);
    expect((await overview()).plans).toEqual([{ id: plan.id, name: 'Neu', items: [item] }]);
    const bad = { name: 'x', items: [{ ...item, exercise: 'gibt_es_nicht' }] };
    expect((await owner.post(`${base()}/plans`, bad)).status).toBe(422);
    expect((await owner.post(`${base()}/plans`, { name: 'x', items: [] })).status).toBe(422);
    expect((await owner.del(`/api/training/plans/${plan.id}`)).status).toBe(204);
    expect((await overview()).plans).toEqual([]);
  });

  it('eigene Übung: benutzt bleibt sie im Verlauf, unbenutzt verschwindet sie ganz', async () => {
    const make = async (name: string) =>
      (await owner.post(`${base()}/exercises`, { name, muscle: 'arms', kind: 'reps' })).body
        .id as string;
    const [used, unused] = [await make('Seilklettern'), await make('Ringe')];
    await makePlan([{ ...item, exercise: used }]);
    for (const id of [used, unused])
      expect((await owner.del(`/api/training/exercises/${id}`)).status).toBe(204);
    expect((await overview()).exercises).toEqual([
      { id: used, name: 'Seilklettern', muscle: 'arms', kind: 'reps', archived: true },
    ]);
  });
});

describe('Laufendes Training', () => {
  it('startet mit den Werten vom letzten Mal, übersteht Neuladen und gibt es nur einmal', async () => {
    const plan = await makePlan();
    const first = await start(plan.id, daysAgo(7));
    expect(first.entries[0]!.sets).toEqual([
      { reps: 8, done: false },
      { reps: 8, done: false },
    ]);
    await finish(first.id, bench([60, 8]));

    const second = await start(plan.id);
    expect(second.entries[0]!.sets).toEqual([
      { weight: 60, reps: 8, done: false },
      { weight: 60, reps: 8, done: false },
    ]);
    const again = await owner.post(`${base()}/start`, { name: 'x', day: today });
    expect(again.status).toBe(409);
    const entries = bench([62.5, 8], [60, 8, false]);
    const patch = await owner.patch(`/api/training/workouts/${second.id}`, { entries });
    expect(patch.status).toBe(204);
    expect((await overview()).active).toMatchObject({ id: second.id, entries });
  });

  it('Abschluss: nur erledigte Sätze, neue Rekorde, wiederholbar', async () => {
    const first = await start(undefined, daysAgo(7));
    expect((await finish(first.id, bench([60, 8]))).records).toEqual([]);
    const second = await start();
    expect((await owner.post(`/api/training/workouts/${second.id}/finish`, {})).status).toBe(422);
    const result = await finish(second.id, bench([65, 5], [70, 3], [80, 1, false]));
    expect(result.workout).toMatchObject({ sets: 2, volume: 535, day: today });
    expect(result.workout.seconds).toBeGreaterThan(0);
    expect(result.records).toMatchObject([{ metric: 'weight', previous: 60, value: 70 }]);
    expect(await finish(second.id)).toEqual(result);

    const data = await overview();
    expect(data.active).toBeNull();
    expect(data.workouts.map((w) => w.id)).toEqual([second.id, first.id]);
    expect(data.records).toContainEqual({
      exercise: 'bench_press',
      metric: 'weight',
      value: 70,
      day: today,
    });
    expect(data.last.bench_press!.day).toBe(today);
    const history = await owner.get(`${base()}/history/bench_press`);
    expect(history.body).toEqual([
      { day: daysAgo(7), values: { weight: 60, e1rm: 76, volume: 480 } },
      { day: today, values: { weight: 70, e1rm: 77, volume: 535 } },
    ]);
    expect((await owner.get(`${base()}/history/quatsch`)).status).toBe(404);
  });

  it('nachträglich korrigieren und löschen', async () => {
    const { id } = await start();
    await finish(id, bench([600, 8]));
    const url = `/api/training/workouts/${id}`;
    const body = { entries: bench([60, 8]), seconds: 1800, note: 'gut' };
    expect((await owner.patch(url, body)).status).toBe(204);
    expect((await owner.get(url)).body).toMatchObject({ volume: 480, seconds: 1800, note: 'gut' });
    expect((await owner.patch(url, { entries: [] })).status).toBe(422);
    expect((await owner.del(url)).status).toBe(204);
    expect((await overview()).records).toEqual([]);
  });
});

describe('Aktivitäten und Wochenziel', () => {
  it('ein Lauf zählt für Rekorde und Woche, Sport nur für die Woche', async () => {
    const run = { kind: 'run', name: 'Laufen', day: today, seconds: 1500, meters: 5000 };
    expect((await owner.post(`${base()}/activities`, run)).status).toBe(201);
    const sport = { kind: 'sport', name: 'Volleyball', day: today, seconds: 3600 };
    expect((await owner.post(`${base()}/activities`, sport)).status).toBe(201);
    const future = { ...run, day: '2999-01-01' };
    expect((await owner.post(`${base()}/activities`, future)).status).toBe(422);
    const data = await overview();
    expect(data.workouts).toHaveLength(2);
    expect(data.records.map((r) => [r.exercise, r.metric, r.value])).toEqual([
      ['run', 'meters', 5000],
      ['run', 'pace', 300],
    ]);

    const summary = async (c = owner) => (await c.get(`${base()}/summary?tz=UTC`)).body;
    expect(await summary()).toEqual({ week: 1, goal: 3, active: false, started: true });
    expect((await owner.put(`${base()}/goal`, { perWeek: 4 })).status).toBe(204);
    expect((await owner.put(`${base()}/goal`, { perWeek: 8 })).status).toBe(422);
    await start();
    expect(await summary()).toMatchObject({ goal: 4, active: true });
    expect(await summary(other)).toEqual({ week: 0, goal: 3, active: false, started: false });
  });
});

describe('Persönlich', () => {
  it('andere Mitglieder sehen und ändern nichts, auch nicht als Owner', async () => {
    const plan = await makePlan();
    const { id } = await start(plan.id);
    const own = await owner.post(`${base()}/exercises`, {
      name: 'Ringe',
      muscle: 'back',
      kind: 'reps',
    });
    expect(await overview(other)).toEqual({
      goal: 3,
      exercises: [],
      plans: [],
      workouts: [],
      active: null,
      records: [],
      last: {},
    });
    const urls = [
      `/api/training/workouts/${id}`,
      `/api/training/plans/${plan.id}`,
      `/api/training/exercises/${own.body.id}`,
    ];
    for (const url of urls) {
      expect((await other.patch(url, { name: 'x' })).status, url).toBe(404);
      expect((await other.del(url)).status, url).toBe(404);
    }
    expect((await other.get(urls[0]!)).status).toBe(404);
    expect((await other.post(`${urls[0]}/finish`, {})).status).toBe(404);
    const theirs = { planId: plan.id, name: 'x', day: today };
    expect((await other.post(`${base()}/start`, theirs)).status).toBe(404);
    const foreign = { name: 'x', items: [{ ...item, exercise: own.body.id }] };
    expect((await other.post(`${base()}/plans`, foreign)).status).toBe(422);
  });

  it('ohne Mitgliedschaft 404, ohne Anmeldung 401', async () => {
    const foreign = (await other.post('/api/workspaces', { name: 'Fremd' })).body.id;
    expect((await owner.get(`/api/workspaces/${foreign}/training`)).status).toBe(404);
    expect((await new Client(app).get(base())).status).toBe(401);
  });
});
