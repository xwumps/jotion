import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { CalendarDto, TaskDto, TasksDto } from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, type Client, createTestApp, resetState, setupOwner } from './helpers';

/** Kalender und Aufgaben über alle Datenbanken */
let app: NestFastifyApplication;
let owner: Client;
let member: Client;
let memberId: string;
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
  ws = o.workspaceId;
  const m = await addMember(app, owner, ws, 'member@test.local');
  member = m.client;
  memberId = m.userId;
});

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const titles = (list: { title: string }[]) => list.map((i) => i.title);

async function database(title: string, scope: 'PRIVATE' | 'TEAM', types: Record<string, object>) {
  const d = (await owner.post(`/api/workspaces/${ws}/databases`, { scope, title })).body;
  const props: Record<string, { id: string; config: { options?: { id: string }[] } }> = {};
  for (const [name, body] of Object.entries(types))
    props[name] = (await owner.post(`/api/databases/${d.id}/properties`, { name, ...body })).body;
  const add = async (name: string, values: Record<string, unknown> = {}) => {
    const res = await owner.post(`/api/databases/${d.id}/rows`, {
      title: name,
      values: Object.fromEntries(Object.entries(values).map(([k, v]) => [props[k]!.id, v])),
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body as { id: string };
  };
  return { id: d.id as string, props, add };
}
const DATE = { type: 'date' };
const calendar = (c: Client, from: string, to: string, tz = 'UTC') =>
  c.get(`/api/workspaces/${ws}/calendar?from=${from}&to=${to}&tz=${encodeURIComponent(tz)}`);
const tasks = (c: Client, query = '') => c.get(`/api/workspaces/${ws}/tasks?tz=UTC${query}`);

async function stranger(): Promise<Client> {
  const m = await addMember(app, owner, ws, `fremd-${randomUUID()}@test.local`);
  await m.client.post('/api/workspaces', { name: 'Eigener' });
  await owner.del(`/api/workspaces/${ws}/members/${m.userId}`);
  return m.client;
}

describe('Kalender', () => {
  it('liefert Einträge und Kalender eines Zeitraums, auch hineinragende', async () => {
    const events = await database('Termine', 'PRIVATE', { Erstellt: DATE, Termin: DATE });
    await database('Ohne Datum', 'PRIVATE', {});
    await events.add('Reise', { Termin: { start: '2027-02-27', end: '2027-03-02' } });
    await events.add('Zahnarzt', { Termin: { start: '2027-03-31T14:00:00Z', hasTime: true } });
    await events.add('Danach', { Termin: { start: '2027-04-02' } });
    const res = await calendar(owner, '2027-03-01', '2027-04-01');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const body = res.body as CalendarDto;
    expect(titles(body.items)).toEqual(['Reise', 'Zahnarzt']);
    expect(body.items[0]).toMatchObject({ day: '2027-02-27', endDay: '2027-03-02', canEdit: true });
    expect(body.calendars).toEqual([
      {
        id: events.id,
        title: 'Termine',
        icon: null,
        propertyId: events.props.Termin!.id,
        tasks: false,
        canEdit: true,
      },
    ]);
    expect(body.truncated).toBe(false);
  });

  it('ordnet Zeiten rund um die Zeitumstellung dem richtigen Tag zu', async () => {
    const events = await database('Termine', 'PRIVATE', { Termin: DATE });
    // 28.3.2027: Beginn der Sommerzeit in Berlin
    await events.add('Vorher', { Termin: { start: '2027-03-27T22:30:00Z', hasTime: true } });
    await events.add('Nachher', { Termin: { start: '2027-03-28T22:30:00Z', hasTime: true } });
    const on = async (d: string) =>
      titles((await calendar(owner, d, d, 'Europe/Berlin')).body.items);
    expect(await on('2027-03-27')).toEqual(['Vorher']);
    expect(await on('2027-03-28')).toEqual([]);
    expect(await on('2027-03-29')).toEqual(['Nachher']);
  });

  it('begrenzt den Zeitraum', async () => {
    expect((await calendar(owner, '2027-01-01', '2027-03-03')).status).toBe(200);
    expect((await calendar(owner, '2027-01-01', '2027-03-04')).status).toBe(422);
    expect((await calendar(owner, '2027-01-02', '2027-01-01')).status).toBe(422);
    expect((await owner.get(`/api/workspaces/${ws}/calendar`)).status).toBe(422);
  });

  it('zeigt anderen nur, was sie sehen dürfen, mit ihren Rechten', async () => {
    const secret = await database('Geheime Liste', 'PRIVATE', { Termin: DATE });
    await secret.add('Geheim', { Termin: { start: day(0) } });
    const team = await database('Team', 'TEAM', { Termin: DATE });
    await team.add('Für alle', { Termin: { start: day(0) } });
    const hidden = await database('Vorstand', 'TEAM', { Termin: DATE });
    await hidden.add('Sitzung', { Termin: { start: day(0) } });
    const set = (id: string, level: string) =>
      owner.put(`/api/pages/${id}/permissions`, { userId: memberId, level });
    await set(team.id, 'view');
    await set(hidden.id, 'none');

    const res = await calendar(member, day(0), day(0));
    const body = res.body as CalendarDto;
    expect(titles(body.items)).toEqual(['Für alle']);
    expect(body.items[0]).toMatchObject({ canEdit: false, canCheck: false });
    expect(body.calendars.map((c) => [c.title, c.canEdit])).toEqual([['Team', false]]);
    expect(JSON.stringify(res.body)).not.toMatch(/Geheim|Vorstand|Sitzung/);
    expect((await calendar(await stranger(), day(0), day(0))).status).toBe(404);
  });
});

describe('Aufgaben', () => {
  const list = async () => {
    const board = await database('Projekt', 'PRIVATE', {
      Fällig: DATE,
      Status: { type: 'status' },
      Priorität: {
        type: 'select',
        config: { options: [{ id: randomUUID(), name: 'Hoch', color: 'red' }] },
      },
      Tags: {
        type: 'multi_select',
        config: { options: [{ id: randomUUID(), name: 'Schule', color: 'blue' }] },
      },
    });
    const option = (name: string, i = 0) => board.props[name]!.config.options![i]!.id;
    return { board, option };
  };

  it('liefert Offenes mit und ohne Datum samt Priorität und Tags, Erledigtes getrennt', async () => {
    const { board, option } = await list();
    await board.add('Irgendwann');
    await board.add('Referat', {
      Fällig: { start: day(3) },
      Priorität: option('Priorität'),
      Tags: [option('Tags')],
    });
    await board.add('Altlast', { Fällig: { start: day(-400) }, Status: option('Status') });
    await board.add('Fertig', { Status: option('Status', 2) });
    const simple = await database('Einkauf', 'PRIVATE', { Erledigt: { type: 'checkbox' } });
    await simple.add('Milch');
    const events = await database('Termine', 'PRIVATE', { Termin: DATE });
    await events.add('Kein Haken', { Termin: { start: day(0) } });

    const res = await tasks(owner);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const body = res.body as TasksDto;
    expect(body.today).toBe(day(0));
    expect(titles(body.tasks).slice(0, 2)).toEqual(['Altlast', 'Referat']);
    expect(titles(body.tasks).sort()).toEqual(['Altlast', 'Irgendwann', 'Milch', 'Referat']);
    const by = (t: string) => body.tasks.find((x: TaskDto) => x.title === t)!;
    expect(by('Referat')).toMatchObject({
      day: day(3),
      done: false,
      priority: { name: 'Hoch', color: 'red', rank: 0 },
      tags: [{ name: 'Schule', color: 'blue' }],
      canCheck: true,
      canEdit: true,
    });
    expect(by('Irgendwann')).toMatchObject({ date: null, day: null, priority: null, tags: [] });
    // Ohne Spalte für ein Datum lässt sich nichts einplanen
    expect(by('Milch')).toMatchObject({ propertyId: null, source: 'Einkauf' });

    const done = (await tasks(owner, '&view=done')).body as TasksDto;
    expect(titles(done.tasks)).toEqual(['Fertig']);
    expect((await tasks(owner, '&view=alles')).status).toBe(422);
  });

  it('verrät keine fremden Aufgaben', async () => {
    const { board } = await list();
    await board.add('Geheim');
    const team = await database('Team', 'TEAM', { Erledigt: { type: 'checkbox' } });
    await team.add('Für alle');
    const secret = await database('Vorstand', 'TEAM', { Erledigt: { type: 'checkbox' } });
    await secret.add('Sitzung');
    await owner.put(`/api/pages/${secret.id}/permissions`, { userId: memberId, level: 'none' });
    await owner.put(`/api/pages/${team.id}/permissions`, { userId: memberId, level: 'view' });
    const body = (await tasks(member)).body as TasksDto;
    expect(titles(body.tasks)).toEqual(['Für alle']);
    expect(body.tasks[0]).toMatchObject({ canCheck: false, canEdit: false });
    expect((await tasks(await stranger())).status).toBe(404);
  });
});
