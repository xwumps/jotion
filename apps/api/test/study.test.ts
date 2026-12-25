import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addMember, type Client, createTestApp, resetState, setupOwner } from './helpers';

/** Lernplan: eigene Datenbank je Person anlegen, füllen, wiederfinden und ersetzen. */
let app: NestFastifyApplication;
let owner: Client;
let ws: string;

beforeAll(async () => {
  ({ app } = await createTestApp());
});
afterAll(async () => {
  await app?.close();
});
beforeEach(async () => {
  await resetState(app);
  ({ client: owner, workspaceId: ws } = await setupOwner(app));
});

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const save = (c: Client, body: unknown) => c.post(`/api/workspaces/${ws}/study-plan`, body);
const get = async (c: Client) => (await c.get(`/api/workspaces/${ws}/study-plan`)).body;
const plan = (exam: string, titles: string[], replace = false) => ({
  exam,
  replace,
  entries: titles.map((title, i) => ({ day: day(i + 2), title, minutes: 45 })),
});

describe('Lernplan', () => {
  it('legt die Datenbank an, schreibt Einträge und zeigt sie unter "Anstehend"', async () => {
    expect(await get(owner)).toEqual({ databaseId: null, open: [] });
    const res = await save(owner, plan('Bio-Klausur', ['Zellatmung', 'Genetik']));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ created: 2, replaced: 0 });
    const db = (await owner.get(`/api/databases/${res.body.databaseId}`)).body;
    expect(db.properties.map((p: { name: string; type: string }) => [p.name, p.type])).toEqual([
      ['Thema', 'title'],
      ['Erledigt', 'checkbox'],
      ['Datum', 'date'],
      ['Klausur', 'select'],
      ['Dauer (Min.)', 'number'],
    ]);
    expect(db.views.map((v: { name: string; type: string }) => [v.name, v.type])).toEqual([
      ['Anstehend', 'table'],
      ['Kalender', 'calendar'],
      ['Alle', 'table'],
    ]);
    const agenda = (await owner.get(`/api/workspaces/${ws}/agenda?days=14`)).body;
    expect(agenda.upcoming.map((i: { title: string }) => i.title)).toEqual([
      'Zellatmung',
      'Genetik',
    ]);
    expect((await get(owner)).open).toEqual([
      { day: day(2), exam: 'Bio-Klausur', minutes: 45 },
      { day: day(3), exam: 'Bio-Klausur', minutes: 45 },
    ]);
  });

  it('nutzt dieselbe Datenbank weiter, auch umbenannt, und legt fehlende Spalten neu an', async () => {
    const id = (await save(owner, plan('Mathe', ['Analysis']))).body.databaseId;
    await owner.patch(`/api/pages/${id}`, { title: 'Abi 2027' });
    const props = (await owner.get(`/api/databases/${id}`)).body.properties;
    const minutes = props.find((p: { type: string }) => p.type === 'number');
    expect((await owner.del(`/api/databases/${id}/properties/${minutes.id}`)).status).toBe(204);
    const again = await save(owner, plan('mathe', ['Stochastik']));
    expect(again.body.databaseId).toBe(id);
    const after = (await owner.get(`/api/databases/${id}`)).body.properties;
    expect(after.filter((p: { type: string }) => p.type === 'number')).toHaveLength(1);
    // Gleiche Klausur in anderer Schreibweise: keine doppelte Option
    const exam = after.find((p: { type: string }) => p.type === 'select');
    expect(exam.config.options).toHaveLength(1);
    // Im Papierkorb: neue Datenbank
    await owner.del(`/api/pages/${id}`);
    expect((await get(owner)).databaseId).toBeNull();
    expect((await save(owner, plan('Mathe', ['Neu']))).body.databaseId).not.toBe(id);
  });

  it('ersetzt nur offene Einträge derselben Klausur', async () => {
    const { databaseId } = (await save(owner, plan('Bio', ['A', 'B', 'C']))).body;
    await save(owner, plan('Englisch', ['X']));
    const rows = (await owner.post(`/api/databases/${databaseId}/query`, {})).body.rows;
    const props = (await owner.get(`/api/databases/${databaseId}`)).body.properties;
    const done = props.find((p: { type: string }) => p.type === 'checkbox').id;
    const a = rows.find((r: { title: string }) => r.title === 'A').id;
    await owner.patch(`/api/databases/${databaseId}/rows/${a}/properties`, {
      values: { [done]: true },
    });
    const res = await save(owner, plan('Bio', ['D'], true));
    expect(res.body).toMatchObject({ created: 1, replaced: 2 });
    const left = (await owner.post(`/api/databases/${databaseId}/query`, {})).body.rows;
    expect(left.map((r: { title: string }) => r.title).sort()).toEqual(['A', 'D', 'X']);
  });

  it('Rechte: jede Person hat einen eigenen, privaten Lernplan', async () => {
    const { client: member } = await addMember(app, owner, ws, 'member@test.local');
    const mine = (await save(owner, plan('Bio', ['A']))).body.databaseId;
    expect(await get(member)).toEqual({ databaseId: null, open: [] });
    expect((await member.get(`/api/databases/${mine}`)).status).toBe(404);
    const theirs = (await save(member, plan('Bio', ['B']))).body.databaseId;
    expect(theirs).not.toBe(mine);
    const foreign = '01890000-0000-7000-8000-000000000000';
    expect((await member.get(`/api/workspaces/${foreign}/study-plan`)).status).toBe(404);
    expect(
      (await member.post(`/api/workspaces/${foreign}/study-plan`, plan('x', ['y']))).status,
    ).toBe(404);
  });

  it('prüft Eingaben', async () => {
    expect((await save(owner, { exam: 'Bio', entries: [] })).status).toBe(422);
    expect((await save(owner, plan('', ['A']))).status).toBe(422);
    const bad = { exam: 'Bio', entries: [{ day: '2027-02-31', title: 'A', minutes: 30 }] };
    expect((await save(owner, bad)).status).toBe(422);
  });
});
