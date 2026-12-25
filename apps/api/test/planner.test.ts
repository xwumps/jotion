import { randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { appendPmContent } from '@jotion/editor/projection';
import type { PlannerDto, PlannerItemDto } from '@jotion/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { DocStore } from '../src/collab/doc-store';
import { addMember, type Client, createTestApp, resetState, setupOwner } from './helpers';

/** Planen: "Mein Tag" */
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

async function database(title: string, scope: 'PRIVATE' | 'TEAM', done?: 'checkbox' | 'status') {
  const d = (await owner.post(`/api/workspaces/${ws}/databases`, { scope, title })).body;
  const prop = async (name: string, type: string) =>
    (await owner.post(`/api/databases/${d.id}/properties`, { name, type })).body;
  const due = await prop('Fällig', 'date');
  const check = done ? await prop(done === 'checkbox' ? 'Erledigt' : 'Status', done) : null;
  const add = async (name: string, date: object, extra: object = {}) =>
    (
      await owner.post(`/api/databases/${d.id}/rows`, {
        title: name,
        values: { [due.id]: date, ...extra },
      })
    ).body as { id: string };
  return { id: d.id as string, due: due.id as string, check, add };
}

const planner = async (c: Client, from = day(0), to = from, tz = 'UTC') =>
  c.get(`/api/workspaces/${ws}/planner?from=${from}&to=${to}&tz=${encodeURIComponent(tz)}`);

describe('Mein Tag', () => {
  it('liefert Termine und Aufgaben des Zeitraums, Überfälliges nur bei abhakbaren Aufgaben', async () => {
    const tasks = await database('Aufgaben', 'PRIVATE', 'checkbox');
    const events = await database('Termine', 'PRIVATE');
    const board = await database('Projekt', 'PRIVATE', 'status');
    const [todo, , complete] = board.check.config.options as { id: string }[];
    await tasks.add('Heute', { start: day(0) });
    await tasks.add('Heute erledigt', { start: day(0) }, { [tasks.check.id]: true });
    await tasks.add('Gestern offen', { start: day(-1) });
    await tasks.add('Gestern erledigt', { start: day(-1) }, { [tasks.check.id]: true });
    await tasks.add('Übermorgen', { start: day(2) });
    await events.add('Zahnarzt', { start: `${day(0)}T15:30:00Z`, hasTime: true });
    await events.add('Reise', { start: day(-3), end: day(3) });
    await events.add('Vergangener Termin', { start: day(-2) });
    await board.add('Status offen', { start: day(-4) }, { [board.check.id]: todo!.id });
    await board.add('Status erledigt', { start: day(-4) }, { [board.check.id]: complete!.id });

    const res = await planner(owner);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const body = res.body as PlannerDto;
    expect(body.today).toBe(day(0));
    expect(titles(body.items)).toEqual(['Reise', 'Heute', 'Heute erledigt', 'Zahnarzt']);
    expect(titles(body.overdue)).toEqual(['Gestern offen', 'Status offen']);
    const by = (t: string) => [...body.items, ...body.overdue].find((i) => i.title === t)!;
    expect(by('Heute')).toMatchObject({
      kind: 'row',
      done: false,
      check: { propertyId: tasks.check.id, on: true, off: false },
      canCheck: true,
      canEdit: true,
      source: 'Aufgaben',
    });
    expect(by('Heute erledigt').done).toBe(true);
    expect(by('Zahnarzt')).toMatchObject({ check: null, canCheck: false, date: { hasTime: true } });
    expect(by('Status offen').check).toEqual({
      propertyId: board.check.id,
      on: complete!.id,
      off: todo!.id,
    });
    const week = (await planner(owner, day(0), day(6))).body as PlannerDto;
    expect(titles(week.items)).toContain('Übermorgen');
  });

  it('rechnet Tage in der Zeitzone des Betrachters', async () => {
    const events = await database('Termine', 'PRIVATE');
    await events.add('Spät', { start: `${day(5)}T23:30:00Z`, hasTime: true });
    expect(titles((await planner(owner, day(5))).body.items)).toEqual(['Spät']);
    expect(titles((await planner(owner, day(5), day(5), 'Europe/Berlin')).body.items)).toEqual([]);
    expect(titles((await planner(owner, day(6), day(6), 'Europe/Berlin')).body.items)).toEqual([
      'Spät',
    ]);
  });

  it('zeigt nur sichtbare Zeilen, mit den Rechten des Betrachters', async () => {
    const own = await database('Privat', 'PRIVATE', 'checkbox');
    await own.add('Geheim', { start: day(0) });
    await own.add('Geheim gestern', { start: day(-1) });
    const team = await database('Team', 'TEAM', 'checkbox');
    await team.add('Für alle', { start: day(0) });
    await owner.put(`/api/pages/${team.id}/permissions`, {
      userId: memberId,
      level: 'view',
    });
    const seen = (await planner(member)).body as PlannerDto;
    expect(titles(seen.items)).toEqual(['Für alle']);
    expect(seen.overdue).toEqual([]);

    const other = await setupStranger();
    expect((await planner(other)).status).toBe(404);
  });

  it('prüft den Zeitraum', async () => {
    expect((await planner(owner, day(2), day(1))).status).toBe(422);
    expect((await planner(owner, day(0), day(40))).status).toBe(422);
    expect((await owner.get(`/api/workspaces/${ws}/planner`)).status).toBe(422);
  });

  it('findet To-dos mit Datumserwähnung, hakt sie ab und verschiebt sie', async () => {
    const todo = (id: string, text: string, date: string) => ({
      type: 'taskItem',
      attrs: { id },
      content: [
        {
          type: 'paragraph',
          attrs: { id: `p-${id}` },
          content: [
            { type: 'text', text },
            { type: 'mention', attrs: { kind: 'date', date } },
          ],
        },
      ],
    });
    const page = (await owner.post(`/api/workspaces/${ws}/pages`, { title: 'Notizen' })).body;
    const doc = new Y.Doc();
    appendPmContent(
      doc,
      [
        {
          type: 'taskList',
          attrs: { id: 'list' },
          content: [todo('a', 'Packen ', day(0)), todo('b', 'Anrufen ', day(-2))],
        },
      ],
      randomUUID,
    );
    await app.get(DocStore).compact(page.id, doc, null);
    doc.destroy();

    let plan = (await planner(owner)).body as PlannerDto;
    expect(plan.items).toMatchObject([
      { kind: 'todo', title: 'Packen', blockId: 'a', source: 'Notizen', canCheck: true },
    ]);
    expect(titles(plan.overdue)).toEqual(['Anrufen']);
    expect((await planner(member)).body.items).toEqual([]);

    const url = (b: string) => `/api/pages/${page.id}/tasks/${b}/date`;
    const move = { from: day(-2), to: day(0) };
    expect((await member.put(url('b'), move)).status).toBe(404);
    expect((await owner.put(url('b'), { from: day(-9), to: day(0) })).status).toBe(404);
    expect((await owner.put(url('b'), { from: day(-2), to: 'bald' })).status).toBe(422);
    expect((await owner.put(url('b'), move)).status).toBe(204);
    expect((await owner.put(`/api/pages/${page.id}/tasks/a`, { checked: true })).status).toBe(204);
    await expect
      .poll(async () => {
        plan = (await planner(owner)).body as PlannerDto;
        return plan.items.map((i: PlannerItemDto) => [i.title, i.done]).sort();
      })
      .toEqual([
        ['Anrufen', false],
        ['Packen', true],
      ]);
    expect(plan.overdue).toEqual([]);
  });
});

/** Mitglied eines anderen Workspace */
async function setupStranger(): Promise<Client> {
  const { client } = await addMember(app, owner, ws, `fremd-${randomUUID()}@test.local`);
  const own = (await client.post('/api/workspaces', { name: 'Eigener' })).body as { id: string };
  expect(own.id).toBeTruthy();
  const me = (await client.get('/api/auth/me')).body.user.id as string;
  await owner.del(`/api/workspaces/${ws}/members/${me}`);
  return client;
}

describe('Schnellerfassung', () => {
  const capture = (c: Client, body: object) =>
    c.post(`/api/workspaces/${ws}/quick-tasks`, { timeZone: 'Europe/Berlin', ...body });
  const settings = (c: Client) => c.get(`/api/workspaces/${ws}/quick-capture`);
  type Prop = { id: string; name: string; type: string; config: { options?: Option[] } };
  type Option = { id: string; name: string };
  const props = async (id: string) =>
    (await owner.get(`/api/databases/${id}`)).body.properties as Prop[];
  const values = async (db: string, row: string) =>
    (await owner.get(`/api/databases/${db}/rows/${row}`)).body as {
      title: string;
      values: Record<string, unknown>;
    };

  it('legt beim ersten Mal die private Liste "Aufgaben" an und füllt alle Spalten', async () => {
    const before = (await settings(owner)).body;
    expect(before).toMatchObject({
      databaseId: null,
      fields: { date: true, tags: true, priority: true },
    });
    // Gleichzeitig: es entsteht trotzdem nur eine Liste
    const [a, b] = await Promise.all([
      capture(owner, { text: 'Mathe S. 12 lernen 2027-01-15 18:30 #schule !hoch' }),
      capture(owner, { text: 'Müll' }),
    ]);
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(b.body.databaseId).toBe(a.body.databaseId);
    const db = a.body.databaseId as string;
    const list = await props(db);
    expect(list.map((p) => [p.name, p.type])).toEqual([
      ['Name', 'title'],
      ['Fällig', 'date'],
      ['Erledigt', 'checkbox'],
      ['Priorität', 'select'],
      ['Tags', 'multi_select'],
    ]);
    const by = (name: string) => list.find((p) => p.name === name)!;
    const row = await values(db, a.body.rows[0].id);
    expect(row.title).toBe('Mathe S. 12 lernen');
    expect(row.values[by('Fällig').id]).toMatchObject({
      start: '2027-01-15T17:30:00.000Z',
      hasTime: true,
    });
    const option = (p: string, name: string) =>
      by(p).config.options!.find((o) => o.name === name)!.id;
    expect(row.values[by('Priorität').id]).toBe(option('Priorität', 'Hoch'));
    expect(row.values[by('Tags').id]).toEqual([option('Tags', 'schule')]);
    // Privat: andere sehen weder Liste noch Aufgaben
    expect((await member.get(`/api/databases/${db}`)).status).toBe(404);
    expect((await settings(owner)).body.databaseId).toBe(db);
  });

  it('mehrere Zeilen, vorhandene Tags, Zeitraum über Mitternacht und Notiz', async () => {
    const r = await capture(owner, {
      text: '- Lesen #Deutsch\n- Schreiben #deutsch\n- Party 2027-01-15 22-2 Uhr',
      defaultDay: '2027-01-10',
      note: 'wird bei mehreren Aufgaben ignoriert',
    });
    expect(titles(r.body.rows)).toEqual(['Lesen', 'Schreiben', 'Party']);
    const list = await props(r.body.databaseId);
    expect(list.find((p) => p.name === 'Tags')!.config.options!.map((o) => o.name)).toEqual([
      'Deutsch',
    ]);
    const due = list.find((p) => p.name === 'Fällig')!.id;
    const get = async (i: number) =>
      (await values(r.body.databaseId, r.body.rows[i].id)).values[due];
    expect(await get(0)).toMatchObject({ start: '2027-01-10', hasTime: false });
    expect(await get(2)).toMatchObject({
      start: '2027-01-15T21:00:00.000Z',
      end: '2027-01-16T01:00:00.000Z',
    });

    const one = await capture(owner, { text: 'Artikel lesen', note: 'https://example.com/a' });
    const content = await owner.get(`/api/pages/${one.body.rows[0].id}/content`);
    expect(JSON.stringify(content.body)).toContain('https://example.com/a');
  });

  it('eigene Datenbank als Ziel: Angaben ohne Spalte bleiben im Titel', async () => {
    const d = (
      await owner.post(`/api/workspaces/${ws}/databases`, { scope: 'TEAM', title: 'Einkauf' })
    ).body;
    const set = await owner.put(`/api/workspaces/${ws}/quick-capture`, { databaseId: d.id });
    expect(set.body).toMatchObject({
      databaseId: d.id,
      fields: { date: false, tags: true, priority: false },
    });
    const r = await capture(owner, { text: 'Milch morgen !hoch #bio' });
    expect(r.body).toMatchObject({ databaseId: d.id, rows: [{ title: 'Milch morgen !hoch' }] });

    // Im Papierkorb: es geht mit der eigenen Liste weiter
    await owner.del(`/api/pages/${d.id}`);
    expect((await settings(owner)).body.databaseId).toBeNull();
    const next = await capture(owner, { text: 'Brot' });
    expect(next.body.databaseId).not.toBe(d.id);
  });

  it('Rechte und Eingaben', async () => {
    const secret = await database('Geheim', 'PRIVATE');
    const url = `/api/workspaces/${ws}/quick-capture`;
    expect((await member.put(url, { databaseId: secret.id })).status).toBe(404);
    const team = await database('Nur lesen', 'TEAM');
    await owner.put(`/api/pages/${team.id}/permissions`, { userId: memberId, level: 'view' });
    expect((await member.put(url, { databaseId: team.id })).status).toBe(403);
    expect((await settings(member)).body.databases).toEqual([]);
    expect(titles((await settings(owner)).body.databases)).toEqual(['Geheim', 'Nur lesen']);

    expect((await capture(owner, { text: '  ' })).status).toBe(422);
    expect((await capture(owner, { text: '- \n-  ' })).status).toBe(422);
    expect((await capture(owner, { text: 'a\n'.repeat(51) })).status).toBe(422);
    expect((await capture(owner, { text: 'a', extra: 1 })).status).toBe(422);
    const stranger = await setupStranger();
    expect((await capture(stranger, { text: 'a' })).status).toBe(404);
    expect((await settings(stranger)).status).toBe(404);
  });
});
