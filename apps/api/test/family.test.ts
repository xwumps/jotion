import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FamilyDto } from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, Client, createTestApp, resetState, setupOwner } from './helpers';

/** Familienplaner: gehört allen Mitgliedern, sonst niemandem */
let app: NestFastifyApplication;
let owner: Client;
let ownerId: string;
let other: Client;
let otherId: string;
let ws: string;

beforeAll(async () => {
  ({ app } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await resetState(app);
  const o = await setupOwner(app);
  owner = o.client;
  ownerId = o.userId;
  ws = o.workspaceId;
  const m = await addMember(app, owner, ws, 'max@test.local');
  other = m.client;
  otherId = m.userId;
});

const RANGE = 'from=2026-01-05&to=2026-01-11';
const load = async (range = RANGE, c = owner) =>
  (await c.get(`/api/workspaces/${ws}/family?${range}`)).body as FamilyDto;
const add = async (part: string, body: object, c = owner) => {
  const res = await c.post(`/api/workspaces/${ws}/family/${part}`, body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as { id: string }).id;
};
const person = (name: string, extra: object = {}) =>
  add('people', { name, color: 'blue', ...extra });
const event = (extra: object) => ({ title: 'Fußball', personIds: [], day: '2026-01-06', ...extra });
const chore = (extra: object) => ({
  title: 'Müll',
  personIds: [],
  weekdays: [1, 4],
  startDay: '2026-01-05',
  ...extra,
});

describe('Personen', () => {
  it('brauchen kein Konto; ein Konto gehört zu höchstens einer Person', async () => {
    const mia = await person('Mia');
    const dad = await person('Papa', { userId: ownerId, icon: { type: 'emoji', value: '🦊' } });
    const again = { name: 'Noch einmal', color: 'red', userId: ownerId };
    expect((await owner.post(`/api/workspaces/${ws}/family/people`, again)).status).toBe(409);
    const nobody = { ...again, userId: '00000000-0000-4000-8000-000000000000' };
    expect((await owner.post(`/api/workspaces/${ws}/family/people`, nobody)).status).toBe(404);
    expect((await load()).people).toMatchObject([
      { id: mia, name: 'Mia', userId: null, stars: 0 },
      { id: dad, userId: ownerId, icon: { value: '🦊' } },
    ]);
    // Alle Mitglieder dürfen ändern
    const put = { name: 'Mama', color: 'green', userId: otherId };
    expect((await other.put(`/api/family/people/${dad}`, put)).status).toBe(204);
    expect((await load()).people[1]).toMatchObject({ name: 'Mama', icon: null, userId: otherId });
  });

  it('entfernt mit der Person, was nur sie betrifft', async () => {
    const mia = await person('Mia');
    const tom = await person('Tom');
    await add('events', event({ title: 'Nur Mia', personIds: [mia] }));
    await add('events', event({ title: 'Beide', personIds: [mia, tom], helperId: mia }));
    await add('events', event({ title: 'Alle' }));
    await add('chores', chore({ title: 'Nur Mia', personIds: [mia] }));
    await add('chores', chore({ title: 'Beide', personIds: [mia, tom] }));
    await add('notes', { text: 'Hallo', color: 'pink', personId: mia });
    expect((await owner.del(`/api/family/people/${mia}`)).status).toBe(204);
    const data = await load();
    expect(data.events.map((e) => [e.title, e.personIds, e.helperId])).toEqual([
      ['Beide', [tom], null],
      ['Alle', [], null],
    ]);
    expect(data.chores.map((c) => [c.title, c.personIds])).toEqual([['Beide', [tom]]]);
    expect(data.notes).toMatchObject([{ text: 'Hallo', personId: null }]);
  });
});

describe('Termine', () => {
  it('lädt, was in den Zeitraum fallen kann', async () => {
    await add('events', event({ title: 'Davor', day: '2025-12-20' }));
    await add('events', event({ title: 'Ferien', day: '2025-12-20', endDay: '2026-01-06' }));
    await add('events', event({ title: 'Jede Woche', day: '2025-12-02', repeat: 'weekly' }));
    await add(
      'events',
      event({ title: 'Vorbei', day: '2025-12-02', repeat: 'weekly', until: '2025-12-30' }),
    );
    await add('events', event({ title: 'Danach', day: '2026-02-01' }));
    expect((await load()).events.map((e) => e.title)).toEqual(['Jede Woche', 'Ferien']);
    expect((await owner.get(`/api/workspaces/${ws}/family`)).status).toBe(422);
    const long = `/api/workspaces/${ws}/family?from=2020-01-01&to=2026-01-01`;
    expect((await owner.get(long)).status).toBe(422);
  });

  it('ein Tag fällt aus oder wird ersetzt, der Rest bleibt', async () => {
    const id = await add('events', event({ repeat: 'weekly', startTime: '17:00' }));
    const skip = (body: object) => owner.post(`/api/family/events/${id}/skip`, body);
    expect((await skip({ day: '2026-01-07' })).status).toBe(422);
    expect((await skip({ day: '2026-01-06' })).status).toBe(204);
    // Schon ausgefallen
    expect((await skip({ day: '2026-01-06' })).status).toBe(422);
    const instead = event({ title: 'Fußball später', day: '2026-01-14', startTime: '18:00' });
    expect((await skip({ day: '2026-01-13', instead })).status).toBe(204);
    const { events } = await load('from=2026-01-12&to=2026-01-18');
    expect(events).toMatchObject([
      { title: 'Fußball', skipped: ['2026-01-06', '2026-01-13'] },
      { title: 'Fußball später', day: '2026-01-14', repeat: 'none' },
    ]);
    // Ändern der Reihe behält die Ausfälle
    const put = event({ title: 'Training', repeat: 'weekly' });
    expect((await owner.put(`/api/family/events/${id}`, put)).status).toBe(204);
    expect((await load()).events[0]).toMatchObject({ title: 'Training', skipped: { length: 2 } });
  });

  it('prüft Eingaben und fremde Personen', async () => {
    const post = (body: object) => owner.post(`/api/workspaces/${ws}/family/events`, body);
    expect((await post(event({ title: ' ' }))).status).toBe(422);
    expect((await post(event({ endTime: '10:00' }))).status).toBe(422);
    expect((await post(event({ personIds: [ownerId] }))).status).toBe(404);
    expect((await owner.post(`/api/workspaces/${ws}/family/quatsch`, {})).status).toBe(404);
  });
});

describe('Aufgaben und Sterne', () => {
  const check = (id: string, personId: string, day: string, done = true) =>
    owner.post(`/api/family/chores/${id}/check`, { personId, day, done });

  it('zählt Sterne einmal, auch wenn jemand einspringt', async () => {
    const mia = await person('Mia');
    const tom = await person('Tom');
    const id = await add('chores', chore({ personIds: [mia, tom], turn: 'day', stars: 3 }));
    expect((await check(id, mia, '2026-01-06')).status).toBe(422);
    const twice = await Promise.all([check(id, mia, '2026-01-05'), check(id, mia, '2026-01-05')]);
    expect(twice.map((r) => r.status)).toEqual([204, 204]);
    const stars = async () => (await load()).people.map((p) => p.stars);
    expect(await stars()).toEqual([3, 0]);
    expect((await check(id, tom, '2026-01-05')).status).toBe(204);
    expect(await stars()).toEqual([0, 3]);
    expect((await load()).checks).toEqual([{ choreId: id, personId: tom, day: '2026-01-05' }]);
    // Weniger Sterne für die Zukunft ändern nichts am Verdienten, Löschen auch nicht
    const put = chore({ personIds: [mia, tom], turn: 'day', stars: 1 });
    expect((await owner.put(`/api/family/chores/${id}`, put)).status).toBe(204);
    expect((await owner.del(`/api/family/chores/${id}`)).status).toBe(204);
    expect(await stars()).toEqual([0, 3]);
    expect((await load()).chores).toEqual([]);
    expect((await check(id, tom, '2026-01-08')).status).toBe(404);
  });

  it('bei "alle" hakt jede Person für sich ab', async () => {
    const mia = await person('Mia');
    const tom = await person('Tom');
    const eva = await person('Eva');
    const id = await add('chores', chore({ personIds: [mia, tom] }));
    expect((await check(id, eva, '2026-01-05')).status).toBe(422);
    await check(id, mia, '2026-01-05');
    await check(id, tom, '2026-01-05');
    expect((await load()).checks).toHaveLength(2);
    await check(id, mia, '2026-01-05', false);
    expect((await load()).checks).toEqual([{ choreId: id, personId: tom, day: '2026-01-05' }]);
  });

  it('löst Belohnungen nur mit genug Sternen ein, auch gleichzeitig', async () => {
    const mia = await person('Mia');
    const id = await add('chores', chore({ stars: 5 }));
    await check(id, mia, '2026-01-05');
    const kino = await add('rewards', { title: 'Kino', cost: 5 });
    const redeem = () => owner.post(`/api/family/rewards/${kino}/redeem`, { personId: mia });
    const both = await Promise.all([redeem(), redeem()]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 422]);
    let data = await load();
    expect(data.people[0]!.stars).toBe(0);
    expect(data.redeemed).toMatchObject([{ personId: mia, title: 'Kino', cost: 5 }]);
    const undo = `/api/family/redemptions/${data.redeemed[0]!.id}/undo`;
    expect((await owner.post(undo, {})).status).toBe(204);
    data = await load();
    expect(data.people[0]!.stars).toBe(5);
    expect(data.redeemed).toEqual([]);
  });

  it('liegen gebliebene einmalige Aufgaben bleiben im Plan', async () => {
    await add('chores', chore({ title: 'Reifen', weekdays: [], startDay: '2025-06-01' }));
    expect((await load()).chores).toHaveLength(1);
  });
});

describe('Rechte', () => {
  it('andere Workspaces sehen und ändern nichts, Personen lassen sich nicht vermischen', async () => {
    const mia = await person('Mia');
    const ids = {
      people: mia,
      events: await add('events', event({ repeat: 'weekly' })),
      chores: await add('chores', chore({})),
      rewards: await add('rewards', { title: 'Kino', cost: 5 }),
      notes: await add('notes', { text: 'Hallo', color: 'pink' }),
    };
    const own = await owner.post('/api/workspaces', { name: 'Anderer' });
    expect(own.status).toBe(201);
    const away = own.body.id as string;
    expect((await other.get(`/api/workspaces/${away}/family?${RANGE}`)).status).toBe(404);
    const mixed = event({ personIds: [mia] });
    expect((await owner.post(`/api/workspaces/${away}/family/events`, mixed)).status).toBe(404);

    // Max verlässt den Workspace und verliert den Zugriff
    expect((await owner.del(`/api/workspaces/${ws}/members/${otherId}`)).status).toBe(204);
    expect((await other.get(`/api/workspaces/${ws}/family?${RANGE}`)).status).toBe(404);
    for (const [part, id] of Object.entries(ids)) {
      expect((await other.put(`/api/family/${part}/${id}`, {})).status).toBe(404);
      expect((await other.del(`/api/family/${part}/${id}`)).status).toBe(404);
    }
    const day = '2026-01-05';
    const posts: [string, object][] = [
      [`events/${ids.events}/skip`, { day: '2026-01-06' }],
      [`chores/${ids.chores}/check`, { personId: mia, day, done: true }],
      [`rewards/${ids.rewards}/redeem`, { personId: mia }],
    ];
    for (const [path, body] of posts)
      expect((await other.post(`/api/family/${path}`, body)).status).toBe(404);
    expect((await new Client(app).get(`/api/workspaces/${ws}/family?${RANGE}`)).status).toBe(401);
  });
});
